// Code intelligence for the AI agent, built on the Babel AST. Called by agent.py:
//   node analyze.js names <file> <startLine> <endLine>
//   node analyze.js lookup <file> <line> <name>
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'

const [command, target, ...args] = process.argv.slice(2)
const git = (cwd, ...a) => execFileSync('git', a, { cwd, encoding: 'utf8' }).trim()
const root = git(path.dirname(target), 'rev-parse', '--show-toplevel')
const relative = (file) => path.relative(root, file).replaceAll('\\', '/')
const names = git(root, 'ls-files', '--', '*.js', '*.jsx', '*.ts', '*.tsx').split('\n').filter(Boolean)

const children = (node) =>
  Object.values(node).flat().filter((c) => c && typeof c.type === 'string')

// Names created by a pattern: x, [a, b], { c, d: e }, ...rest
function bound(node) {
  if (!node) return []
  if (node.type === 'Identifier') return [node.name]
  if (node.type === 'ArrayPattern') return node.elements.flatMap(bound)
  if (node.type === 'ObjectPattern') return node.properties.flatMap((p) => bound(p.value || p.argument))
  if (node.type === 'RestElement') return bound(node.argument)
  if (node.type === 'AssignmentPattern') return bound(node.left)
  return []
}

// One pass over a file: what it declares, uses, calls, imports and renders
function index(file) {
  const info = { file, declarations: [], references: [], calls: [], imports: [], exports: [], elements: [], effects: [] }
  let program
  try {
    const code = readFileSync(path.join(root, file), 'utf8')
    info.text = code.split('\n')
    program = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] }).program
  } catch {
    info.text ??= []
    return info
  }

  const declare = (name, kind, node, scope, extra = {}) =>
    info.declarations.push({
      file, name, kind, line: node.loc.start.line, end: node.loc.end.line,
      from: scope.loc.start.line, to: scope.loc.end.line, ...extra,
    })
  const use = (name, node) => info.references.push({ name, line: node.loc.start.line })

  const walk = (node, scope, parent, key) => {
    const type = node.type
    if (type.startsWith('TS') && !type.endsWith('Expression')) return

    if (type === 'ImportDeclaration') {
      for (const s of node.specifiers) {
        const imported = s.type === 'ImportDefaultSpecifier' ? 'default' : s.imported?.name
        info.imports.push({ local: s.local.name, imported, from: node.source.value })
        declare(s.local.name, 'import', node, scope)
      }
      return
    }
    if (type === 'ExportDefaultDeclaration') {
      info.exports.push({ name: 'default', local: node.declaration.id?.name ?? node.declaration.name })
    }
    if (type === 'ExportNamedDeclaration') {
      for (const s of node.specifiers) {
        info.exports.push({ name: s.exported.name, local: s.local.name, from: node.source?.value })
      }
      if (node.source) return
    }
    if (type === 'VariableDeclaration') {
      for (const d of node.declarations) {
        const isState = d.init?.callee?.name === 'useState' && d.id.type === 'ArrayPattern'
        if (isState) {
          const [state, setter] = d.id.elements.map((e) => e?.name)
          if (state) declare(state, 'state', node, scope, { partner: setter })
          if (setter) declare(setter, 'state setter', node, scope, { partner: state })
        } else {
          const kind = d.init?.type.includes('Function') ? 'function' : 'variable'
          bound(d.id).forEach((n) => declare(n, kind, node, scope))
        }
      }
    }
    if (type === 'FunctionDeclaration' && node.id) declare(node.id.name, 'function', node, scope)
    if (type.includes('Function')) {
      const component = node.id?.name ?? (parent?.type === 'VariableDeclarator' ? parent.id.name : '')
      node.params.flatMap(bound).forEach((n) => declare(n, 'prop or parameter', node, node, { component }))
      scope = node
    }
    if (type === 'BlockStatement') scope = node

    if (type === 'CallExpression') {
      const { callee } = node
      const name = callee.type === 'Identifier' ? callee.name
        : callee.property ? `${callee.object.name ?? ''}.${callee.property.name}` : ''
      if (name) info.calls.push({ name, line: node.loc.start.line, text: info.text[node.loc.start.line - 1].trim() })
      if (name === 'useEffect') info.effects.push({ line: node.loc.start.line, end: node.loc.end.line })
    }
    if (type === 'JSXOpeningElement') {
      const attributes = node.attributes.map((a) => ({ name: a.name?.name, line: a.loc.start.line }))
      info.elements.push({ tag: node.name.name ?? '', line: node.loc.start.line, attributes })
      if (/^[A-Z]/.test(node.name.name ?? '')) use(node.name.name, node)
      if (node.name.object) use(node.name.object.name, node)
    }

    const declares =
      (key === 'id' && parent?.type !== 'JSXElement') || key === 'params' ||
      (key === 'property' && !parent.computed) || (key === 'key' && !parent.computed)
    if (type === 'Identifier' && !declares) use(node.name, node)

    for (const [childKey, value] of Object.entries(node)) {
      for (const child of [value].flat()) {
        if (child && typeof child.type === 'string') walk(child, scope, node, childKey)
      }
    }
  }
  children(program).forEach((c) => walk(c, program, program, 'body'))
  return info
}

const files = new Map(names.map((name) => [name, index(name)]))

// './data' -> 'src/data.js'
function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null
  const base = path.posix.join(path.posix.dirname(from), spec)
  return ['', '.js', '.jsx', '.ts', '.tsx', '/index.js', '/index.jsx', '/index.ts', '/index.tsx']
    .map((ending) => base + ending)
    .find((name) => files.has(name))
}

// The declaration a name refers to at a given line, following imports
function resolve(file, name, line, depth = 0) {
  const info = files.get(file)
  if (!info || depth > 5) return null
  const found = info.declarations
    .filter((d) => d.name === name && d.from <= line && line <= d.to)
    .sort((a, b) => a.to - a.from - (b.to - b.from))[0]
  if (found?.kind !== 'import') return found ?? null
  const source = info.imports.find((i) => i.local === name)
  return resolveExport(resolveImport(file, source.from), source.imported, depth + 1) ?? found
}

function resolveExport(file, name, depth) {
  const info = files.get(file)
  if (!info || depth > 5) return null
  const exported = info.exports.find((e) => e.name === name)
  if (exported?.from) return resolveExport(resolveImport(file, exported.from), exported.local, depth + 1)
  const local = exported?.local ?? name
  return info.declarations.find((d) => d.name === local && d.kind !== 'import') ?? null
}

// Names used between two lines that we can find a declaration for
function namesIn(file, start, end) {
  const seen = new Map()
  for (const r of files.get(file)?.references ?? []) {
    if (r.line < start || r.line > end || seen.has(r.name)) continue
    const declaration = resolve(file, r.name, r.line)
    if (declaration && declaration.kind !== 'import') seen.set(r.name, { name: r.name, file, line: r.line })
  }
  return [...seen.values()]
}

function lookup(file, line, name) {
  const found = resolve(file, name, line)
  if (!found) return { found: false }
  const inside = (x) => x.line >= found.line && x.line <= found.end
  const text = (f, n) => ({ file: f, line: n, text: files.get(f).text[n - 1].trim().slice(0, 160) })

  // Where it is used, in this file and in files that import it
  const uses = []
  for (const [f, info] of files) {
    for (const r of info.references) {
      if (r.name !== name && !info.imports.some((i) => i.local === r.name)) continue
      if (resolve(f, r.name, r.line) !== found) continue
      if (!(f === found.file && r.line === found.line) && uses.length < 8) uses.push(text(f, r.line))
    }
  }

  const info = files.get(found.file)
  const related = []
  const next = found.kind === 'function' || found.kind === 'variable'
    ? namesIn(found.file, found.line, found.end) : []
  if (found.partner) next.push({ name: found.partner, file: found.file, line: found.line })

  // Effects that fill a state, for example from an API
  const setter = found.kind === 'state' ? found.partner : found.kind === 'state setter' ? name : null
  for (const effect of info.effects) {
    const fills = info.references.some((r) => r.name === setter && r.line >= effect.line && r.line <= effect.end)
    if (fills) related.push({ file: found.file, line: effect.line, end: effect.end })
  }

  // A prop: find where the component is given it
  const passedFrom = []
  if (found.kind === 'prop or parameter' && found.component) {
    for (const [f, other] of files) {
      for (const element of other.elements) {
        if (element.tag !== found.component) continue
        for (const a of element.attributes.filter((x) => x.name === name)) {
          passedFrom.push(text(f, a.line))
          next.push(...namesIn(f, a.line, a.line))
        }
      }
    }
  }

  const calls = info.calls.filter(inside)
  return {
    found: true,
    name,
    kind: found.kind,
    file: found.file,
    line: found.line,
    end: found.end,
    uses,
    passedFrom: passedFrom.slice(0, 5),
    calls: [...new Set(calls.map((c) => c.name))],
    api: calls.filter((c) => /^(fetch$|axios)/.test(c.name)).map((c) => c.text),
    renders: [...new Set(info.elements.filter(inside).map((e) => e.tag).filter((t) => /^[A-Z]/.test(t)))],
    related,
    next,
  }
}

const file = relative(target)
const result = command === 'names'
  ? namesIn(file, Number(args[0]), Number(args[1]))
  : lookup(file, Number(args[0]), args[1])
console.log(JSON.stringify(result))
