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
    // if (node.type === 'JSXOpeningElement' && node.name.name === 'button') {
    //   const label = JSON.stringify(`${file}:${node.loc.start.line}`)
    //   output.appendLeft(node.name.end, ` data-verita={${label}}`)
    // }
    if (
      node.type === 'JSXOpeningElement'
    ) {
      const label = JSON.stringify(`${file}:${node.loc.start.line}`)
      output.appendLeft(node.name.end, ` data-verita={${label}}`)
    }
    Object.values(node).flat().forEach(walk)
  }
  walk(ast.program)

  return { code: output.toString(), map: output.generateMap({ hires: true }) }
}

export default function verita() {
  let root

  return {
    name: 'verita',
    apply: 'serve',
    enforce: 'pre',
    configResolved(config) {
      root = config.root
    },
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