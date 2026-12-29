import { readFileSync } from 'node:fs'
import path from 'node:path'
import { parse } from '@babel/parser'
import MagicString from 'magic-string'

// The only job here: label each JSX element with its file and lines
export function tag(code, file) {
  const ast = parse(code, { sourceType: 'module', plugins: ['jsx', 'typescript'] })
  const output = new MagicString(code)

  const walk = (node) => {
    if (!node || typeof node.type !== 'string') return

    if (node.type === 'JSXElement') {
      const tagName = node.openingElement.name
      const name = code.slice(tagName.start, tagName.end)
      if (!/Fragment$/.test(name)) {
        // HTML elements show where they are defined, components where they are used
        const attribute = /^[a-z][^.]*$/.test(name) ? 'data-verita' : 'data-verita-used'
        const label = JSON.stringify(`${file}:${node.loc.start.line}:${node.loc.end.line}`)
        output.appendLeft(tagName.end, ` ${attribute}={${label}}`)
      }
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
