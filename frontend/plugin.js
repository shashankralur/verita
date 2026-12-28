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

// Adds where each HTML element is, and where the values it uses are declared
function tag(code, file) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] })
  const output = new MagicString(code)

  const walk = (node, scope, used) => {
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

    if (node.type.includes('Function')) {
      scope = new Map(scope)
      // Parameters such as props or a .map() item are declared elsewhere, so skip them
      node.params.flatMap(namesIn).forEach((name) => scope.set(name, null))
    }

    if (node.type === 'Identifier' && used && scope.get(node.name)) {
      used.set(node.name, scope.get(node.name))
    }

    const isElement =
      node.type === 'JSXElement' &&
      node.openingElement.name.type === 'JSXIdentifier' &&
      !/Fragment$/.test(code.slice(node.openingElement.name.start, node.openingElement.name.end))
    if (node.type === 'JSXElement') used = new Map()

    for (const [key, value] of Object.entries(node)) {
      if (isNotAUse(node, key)) continue
      for (const child of [value].flat()) walk(child, scope, used)
    }

    if (isElement) addLabels(node, used)
  }

  const addLabels = (node, used) => {
    const { start } = node.loc
    const isContainer =
      LAYOUT.test(node.openingElement.name.name) && node.children.some((c) => c.type === 'JSXElement')
    const { end } = isContainer ? node.openingElement.loc : node.loc
    let labels = ` data-verita={${JSON.stringify(`${file}:${start.line}:${end.line}`)}}`

    const uses = new Map()
    for (const [name, loc] of used) {
      if (loc.start.line >= start.line && loc.end.line <= end.line) continue
      const key = `${loc.start.line}:${loc.end.line}`
      const entry = uses.get(key) || { names: [], line: loc.start.line, end: loc.end.line }
      entry.names.push(name)
      uses.set(key, entry)
    }
    if (uses.size) {
      labels += ` data-verita-uses={${JSON.stringify(JSON.stringify([...uses.values()]))}}`
    }

    output.appendLeft(node.openingElement.name.end, labels)
  }

  walk(ast.program, new Map(), null)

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