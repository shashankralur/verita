import { readFileSync } from 'node:fs'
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

// Adds where each HTML element is, and where the values it uses are declared
function tag(code, file) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] })
  const output = new MagicString(code)

  const tagName = (node) => code.slice(node.openingElement.name.start, node.openingElement.name.end)

  const walk = (node, scope, used, owner) => {
    if (!node || typeof node.type !== 'string') return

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
    if (declared && /^[A-Z]/.test(node.id?.name ?? '')) owner = node.id.name

    if (node.type.includes('Function')) {
      scope = new Map(scope)
      // Parameters such as props or a .map() item are declared elsewhere, so skip them
      node.params.flatMap(namesIn).forEach((name) => scope.set(name, null))
    }

    if (node.type === 'Identifier' && used && scope.get(node.name)) {
      used.set(node.name, scope.get(node.name))
    }

    if (node.type === 'JSXElement') used = new Map()

    for (const [key, value] of Object.entries(node)) {
      if (isNotAUse(node, key)) continue
      for (const child of [value].flat()) walk(child, scope, used, owner)
    }

    if (node.type === 'JSXElement') addLabels(node, used, owner)
  }

  const addLabels = (node, used, owner) => {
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
    for (const [variable, loc] of used) {
      if (loc.start.line >= start.line && loc.end.line <= end.line) continue
      const key = `${loc.start.line}:${loc.end.line}`
      const entry = uses.get(key) || { names: [], line: loc.start.line, end: loc.end.line }
      entry.names.push(variable)
      uses.set(key, entry)
    }
    if (uses.size) labels += attribute(`${prefix}-uses`, JSON.stringify([...uses.values()]))

    output.appendLeft(tagName.end, labels)
  }

  walk(ast.program, new Map(), null, null)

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
      return tag(code, path.resolve(filename).replaceAll('\\', '/'))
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