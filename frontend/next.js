import { fileURLToPath } from 'node:url'

const panel = fileURLToPath(new URL('./panel.js', import.meta.url))

export default function withVerita(config = {}){
    return {
        ...config,
        webpack(webpackConfig, options) {
            if (config.webpack) webpackConfig = config.webpack(webpackConfig, options)
            if (!options.dev || options.isServer) return webpackConfig

            const entry = webpackConfig.entry
            webpackConfig.entry = async () => {
                const entries = await entry()
                for (const name of ['main.js', 'main-app']) entries[name]?.push(panel)
                    return entries
            }
            return webpackConfig
        }
    }
}