import { fileURLToPath } from 'node:url'

const here = (name) => fileURLToPath(new URL(name, import.meta.url))

// Adds Verita to a Next.js app during development (webpack, not Turbopack)
export default function withVerita(nextConfig = {}) {
  return {
    ...nextConfig,
    webpack(config, options) {
      if (nextConfig.webpack) config = nextConfig.webpack(config, options)
      if (!options.dev) return config

      // Tag elements on both server and browser builds, so their HTML matches
      config.module.rules.push({
        test: /\.(jsx|tsx)$/,
        exclude: /node_modules/,
        enforce: 'pre',
        use: [here('./verita-loader.cjs')],
      })

      // Add the side panel to the browser code
      if (!options.isServer) {
        const originalEntry = config.entry
        config.entry = async () => {
          const entries = await originalEntry()
          for (const name of ['main.js', 'main-app']) {
            if (Array.isArray(entries[name])) entries[name].push(here('./panel.js'))
          }
          return entries
        }
      }
      return config
    },
  }
}
