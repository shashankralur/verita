import { readFileSync } from 'node:fs'
// Adds the Verita panel to any Vite app during development
export default function verita() {
  return {
    name: 'verita',
    apply: 'serve',
    transformIndexHtml: () => [
      {
        tag: 'script',
        children: readFileSync(new URL('./panel.js', import.meta.url), 'utf8'),
        injectTo: 'body',
      },
    ],
  }
}
