import { readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'
import MagicString from 'magic-string'

// Variable names created by a pattern: x, [a, b], { c, d: e }, ...rest
function namesIn(node) {
  if (!node) return []
  if (node.type === 'Identifier') return [node.name]
  if (node.type === 'ArrayPattern') return node.elements.flatMap(namesIn)
  if (node.type === 'ObjectPattern') return node.properties.flatMap((p) => namesIn(p.value || p.argument))
  if (node.type === 'RestElement') return namesIn(node.argument)
  if (node.type === 'AssignmentPattern') return namesIn(node.left)
  return []
}

// Keys that hold names being declared or labels, not values being used
function isNotAUse(node, key) {
  if (['typeAnnotation', 'typeArguments', 'typeParameters', 'returnType'].includes(key)) return true
  if (node.type === 'VariableDeclarator') return key === 'id'
  if (node.type.includes('Function')) return key === 'id' || key === 'params'
  if (node.type.includes('MemberExpression')) return key === 'property' && !node.computed
  if (node.type.includes('Property')) return key === 'key' && !node.computed
  return false
}

// Layout tags with elements inside: track only their own opening tag, not everything inside
const LAYOUT = /^(div|section|main|header|footer|nav|aside|article|form|table|thead|tbody|tr|ul|ol)$/

// These accept no extra attributes
const WRAPPERS = /(^|\.)(Fragment|StrictMode|Suspense|Profiler|Provider|Consumer)$/

// Runs a function on a node and everything inside it
function visit(node, fn) {
  if (!node || typeof node.type !== 'string') return
  fn(node)
  Object.values(node).flat().forEach((child) => visit(child, fn))
}

// Builds a plain sentence about what an element's onClick does, using only the code
function describer(program, code) {
  const source = (node) => code.slice(node.start, node.end)
  const setters = new Map() // setOpen -> open
  const functions = new Map() // name -> function
  const controls = new Map() // open -> the elements it shows

  const elementName = (element) => {
    // Prefer the title (<Modal.Title>) over all the text inside
    let title
    visit(element, (n) => {
      if (n.type === 'JSXElement' && /Title$/.test(source(n.openingElement.name))) title ??= n
    })
    let text = ''
    visit(title ?? element, (n) => {
      if (n.type === 'JSXText' && n.value.trim()) text += ` ${n.value.trim()}`
    })
    text = text.trim().slice(0, 80)
    return `<${source(element.openingElement.name)}>` + (text ? ` “${text}”` : '')
  }

  const addControl = (condition, element) => {
    visit(condition, (n) => {
      if (n.type !== 'Identifier') return
      if (!controls.has(n.name)) controls.set(n.name, new Set())
      controls.get(n.name).add(elementName(element))
    })
  }

  visit(program, (node) => {
    if (node.type === 'VariableDeclarator') {
      const { id, init } = node
      if (id.type === 'ArrayPattern' && init?.callee?.name === 'useState' && id.elements[1]) {
        setters.set(id.elements[1].name, id.elements[0]?.name)
      }
      if (init?.type.includes('Function')) functions.set(id.name, init)
    }
    if (node.type === 'FunctionDeclaration' && node.id) functions.set(node.id.name, node)

    // <Modal show={open}>
    if (node.type === 'JSXElement') {
      for (const a of node.openingElement.attributes) {
        if (['show', 'open', 'isOpen', 'visible'].includes(a.name?.name) && a.value?.expression) {
          addControl(a.value.expression, node)
        }
      }
    }
    // {open && <Panel />}
    if (node.type === 'LogicalExpression' && node.operator === '&&' && node.right.type === 'JSXElement') {
      addControl(node.left, node.right)
    }
  })

  return (openingElement) => {
    const onClick = openingElement.attributes.find((a) => a.name?.name === 'onClick')
    let handler = onClick?.value?.expression
    if (!handler) return ''

    const steps = []
    let conditional = false

    const explainCall = (name, args, depth) => {
      if (name === 'alert' || name === 'confirm') {
        const box = name === 'alert' ? 'an alert' : 'a confirm box'
        steps.push(`shows ${box} with ${args[0] ? source(args[0]).slice(0, 80) : 'no message'}`)
      } else if (name === 'fetch' || name.startsWith('axios')) {
        steps.push(`requests ${args[0] ? source(args[0]).slice(0, 80) : 'data'}`)
      } else if (setters.has(name)) {
        const state = setters.get(name)
        const value = args[0] ? source(args[0]) : ''
        const shown = [...(controls.get(state) ?? [])].join(' and ')
        if (shown && value === 'true') steps.push(`shows ${shown}`)
        else if (shown && value === 'false') steps.push(`hides ${shown}`)
        else steps.push(`sets ${state} to ${value.slice(0, 60)}`)
      } else if (functions.has(name) && depth < 2) {
        explainBody(functions.get(name), depth + 1)
      } else {
        steps.push(`calls ${name}(), which Verita can’t follow yet`)
      }
    }

    const explainBody = (fn, depth) => {
      visit(fn.body, (n) => {
        if (n.type === 'IfStatement' || n.type === 'ConditionalExpression') conditional = true
        if (n.type === 'CallExpression') {
          // Also handles window.alert(...) and window.confirm(...)
          const { callee } = n
          const name = callee.type === 'Identifier' ? callee.name
            : callee.object?.name === 'window' ? callee.property.name
            : callee.object?.name === 'axios' ? `axios.${callee.property.name}` : null
          if (name) explainCall(name, n.arguments, depth)
        }
      })
    }

    if (handler.type === 'Identifier') explainCall(handler.name, [], 0)
    else if (handler.type.includes('Function')) explainBody(handler, 0)

    if (!steps.length) return 'Verita can’t tell what this click does yet.'
    return `Clicking ${conditional ? 'may do this: it ' : ''}${[...new Set(steps)].join(', then ')}.`
  }
}

const parseCode = (code) =>
  parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] })

// Finds the file behind a relative import such as './data'
function resolveImport(from, spec) {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(from), spec)
  const endings = ['', '.js', '.jsx', '.ts', '.tsx', '/index.js', '/index.jsx', '/index.ts', '/index.tsx']
  return endings.map((e) => base + e).find((p) => {
    try { return statSync(p).isFile() && /\.[jt]sx?$/.test(p) } catch { return false }
  })
}

// Where an exported name is declared in another file
function findExport(file, name, depth = 0) {
  if (!file || depth > 3) return null
  let body
  try { body = parseCode(readFileSync(file, 'utf8')).program.body } catch { return null }
  const declared = (wanted) => {
    for (const statement of body) {
      const item = statement.declaration ?? statement
      const names = item.type === 'VariableDeclaration' ? item.declarations.flatMap((d) => namesIn(d.id))
        : namesIn(item.id)
      if (names.includes(wanted)) return { file, loc: item.loc }
    }
    return null
  }
  for (const s of body) {
    if (name === 'default' && s.type === 'ExportDefaultDeclaration') {
      return s.declaration.type === 'Identifier' ? declared(s.declaration.name) : { file, loc: s.loc }
    }
    for (const spec of s.type === 'ExportNamedDeclaration' ? s.specifiers : []) {
      if (spec.exported.name !== name) continue
      return s.source
        ? findExport(resolveImport(file, s.source.value), spec.local.name, depth + 1)
        : declared(spec.local.name)
    }
    if (s.type === 'ExportNamedDeclaration' && s.declaration) {
      const found = declared(name)
      if (found) return found
    }
  }
  return null
}

// useEffect blocks that fill a state, for example with data from an API
function findLoaders(program) {
  const setters = new Map()
  const effects = []
  visit(program, (n) => {
    if (n.type === 'VariableDeclarator' && n.init?.callee?.name === 'useState' && n.id.elements?.[1]) {
      setters.set(n.id.elements[1].name, n.id.elements[0]?.name)
    }
    if (n.type === 'CallExpression' && n.callee.name === 'useEffect') effects.push(n)
  })
  const loaders = new Map()
  for (const effect of effects) {
    visit(effect, (n) => {
      const state = n.type === 'Identifier' && setters.get(n.name)
      if (state) loaders.set(state, effect.loc)
    })
  }
  return loaders
}

// Adds where each HTML element is, and where the values it uses are declared
export function tag(code, file, watch = () => {}) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] })
  const output = new MagicString(code)
  const loaders = findLoaders(ast.program)

  // Local name -> where the imported value or function is declared
  const imports = new Map()
  for (const statement of ast.program.body) {
    if (statement.type !== 'ImportDeclaration') continue
    const target = resolveImport(file, statement.source.value)
    if (!target) continue
    for (const spec of statement.specifiers) {
      const name = spec.type === 'ImportDefaultSpecifier' ? 'default' : spec.imported?.name
      const found = name && findExport(target, name)
      if (!found) continue
      watch(found.file)
      imports.set(spec.local.name, { ...found.loc, file: found.file.replaceAll('\\', '/') })
    }
  }
  const describe = describer(ast.program, code)

  const tagName = (node) => code.slice(node.openingElement.name.start, node.openingElement.name.end)

  // Code that reads the current row's data while the app runs
  const rowValue = (param) => {
    const data =
      param?.type === 'Identifier' ? param.name
      : param?.type === 'ObjectPattern' ? `{ ${param.properties.flatMap((p) => namesIn(p.value || p.argument)).join(', ')} }`
      : null
    return data && `(() => { try { return JSON.stringify(${data}) } catch { return undefined } })()`
  }

  const walk = (node, scope, used, owner, row = null) => {
    if (!node || typeof node.type !== 'string') return

    // Inside items.map((item) => ...), remember the item
    if (node.type === 'CallExpression' && node.callee.property?.name === 'map') {
      const fn = node.arguments[0]
      if (fn?.type.includes('Function')) fn.veritaRow = rowValue(fn.params[0])
    }
    if (node.veritaRow) row = node.veritaRow

    if (node.type === 'Program' || node.type === 'BlockStatement') {
      scope = new Map(scope)
      for (const statement of node.body) {
        const item = statement.type.startsWith('Export') ? statement.declaration : statement
        if (!item) continue
        const names =
          item.type === 'VariableDeclaration' ? item.declarations.flatMap((d) => namesIn(d.id))
          : item.type === 'FunctionDeclaration' ? namesIn(item.id)
          : []
        names.forEach((name) => scope.set(name, item.loc))
      }
    }

    // Remember which component we are inside (component names start with a capital)
    const declared = node.type === 'VariableDeclarator' || node.type === 'FunctionDeclaration'
    if (declared && /^[A-Z]/.test(node.id?.name ?? '')) {
      owner = node.id.name
      const component = node.type === 'FunctionDeclaration' ? node : node.init
      if (component) component.veritaComponent = owner
    }

    if (node.type.includes('Function')) {
      scope = new Map(scope)
      // Parameters such as props or a .map() item are declared elsewhere, so skip them
      node.params.flatMap(namesIn).forEach((name) => scope.set(name, null))

      // ...except a component's own props, which we look up where it is used
      const props = node.veritaComponent && node.params[0]
      if (props?.type === 'Identifier') scope.set(props.name, { object: true })
      if (props?.type === 'ObjectPattern') {
        for (const p of props.properties) {
          if (p.key) namesIn(p.value).forEach((name) => scope.set(name, { prop: p.key.name }))
        }
      }
    }

    if (node.type === 'Identifier' && used && scope.get(node.name)) {
      const found = scope.get(node.name)
      if (!found.object) used.set(node.name, found)
    }
    // props.title
    if (used && node.type.includes('MemberExpression') && scope.get(node.object.name)?.object) {
      used.set(`props.${node.property.name}`, { prop: node.property.name })
    }

    if (node.type === 'JSXElement') used = new Map()

    // Only the outer HTML element of a row needs the data
    const isHtmlElement =
      node.type === 'JSXElement' && /^[a-z]/.test(node.openingElement.name.name ?? '')
    const ownRow = isHtmlElement ? row : null
    if (ownRow) row = null

    for (const [key, value] of Object.entries(node)) {
      if (isNotAUse(node, key)) continue
      for (const child of [value].flat()) walk(child, scope, used, owner, row)
    }

    if (node.type === 'JSXElement') addLabels(node, used, owner, ownRow)
  }

  const addLabels = (node, used, owner, row) => {
    const tagName = node.openingElement.name
    const name = code.slice(tagName.start, tagName.end)
    if (/Fragment$/.test(name)) return

    // HTML elements record where they are defined; components record where they are used.
    // Different attribute names stop one from overwriting the other.
    const isHtml = tagName.type === 'JSXIdentifier' && /^[a-z]/.test(name)
    const prefix = isHtml ? 'data-verita' : 'data-verita-used'

    const hasElements = node.children.some((c) => c.type === 'JSXElement')
    const hasText = node.children.some((c) => c.type === 'JSXText' && c.value.trim())
    const isContainer = hasElements && (isHtml ? LAYOUT.test(name) : !hasText)

    const { start } = node.loc
    const { end } = isContainer ? node.openingElement.loc : node.loc
    const attribute = (key, value) => ` ${key}={${JSON.stringify(value)}}`

    let labels = attribute(prefix, `${file}:${start.line}:${end.line}`)
    if (owner) labels += attribute(`${prefix}-owner`, owner)

    const uses = new Map()
    const props = []
    const add = (variable, loc) => {
      if (!loc.file && loc.start.line >= start.line && loc.end.line <= end.line) return
      const key = `${loc.file ?? ''}:${loc.start.line}:${loc.end.line}`
      const entry = uses.get(key)
        || { names: [], file: loc.file, line: loc.start.line, end: loc.end.line }
      entry.names.push(variable)
      uses.set(key, entry)
    }
    for (const [variable, found] of used) {
      if (found.prop) props.push(found.prop)
      else {
        add(variable, found)
        if (loaders.has(variable)) add(`${variable} is loaded here`, loaders.get(variable))
      }
    }
    if (uses.size) labels += attribute(`${prefix}-uses`, JSON.stringify([...uses.values()]))
    if (isHtml && owner && props.length) {
      labels += attribute('data-verita-props', JSON.stringify({ component: owner, names: props }))
    }

    const does = describe(node.openingElement)
    if (does) labels += attribute(`${prefix}-does`, does)

    if (row) labels += ` data-verita-row={${row}}`

    output.appendLeft(tagName.end, labels)
  }

  walk(ast.program, imports, null, null)

  return { code: output.toString(), map: output.generateMap({ hires: true }) }
}

export default function verita() {
  return {
    name: 'verita',
    apply: 'serve',
    enforce: 'pre',
    transform(code, id) {
      const filename = id.split('?')[0]
      if (!/\.[jt]sx$/.test(filename) || filename.includes('node_modules')) return null
      const file = path.resolve(filename).replaceAll('\\', '/')
      return tag(code, file, (used) => this.addWatchFile(used))
    },
    transformIndexHtml: () => [
      {
        tag: 'script',
        children: readFileSync(new URL('./panel.js', import.meta.url), 'utf8'),
        injectTo: 'body',
      },
    ],
  }
}