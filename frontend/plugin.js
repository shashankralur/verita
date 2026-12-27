import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'
import MagicString from 'magic-string'

// Adds data-verita="file:line" to every <button> in JSX/TSX
function tag(code, file) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] })
  const output = new MagicString(code)

  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return
    // Tag HTML elements only (lowercase names), not React components or fragments
    if (node.type === 'JSXElement' && /^[a-z]/.test(node.openingElement.name.name)) {
      const { start, end } = node.loc
      const label = JSON.stringify(`${file}:${start.line}:${end.line}`)
      output.appendLeft(node.openingElement.name.end, ` data-verita={${label}}`)
    }
    Object.values(node).flat().forEach(walk)
  }
  walk(ast.program)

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