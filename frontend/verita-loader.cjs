// webpack loader: does the same tagging as the Vite plugin
module.exports = function veritaLoader(code) {
  const done = this.async()
  const file = this.resourcePath.replaceAll('\\', '/')

  import('./plugin.js')
    .then(({ tag }) => {
      const result = tag(code, file, (used) => this.addDependency(used))
      done(null, result.code, { ...result.map, sources: [this.resourcePath] })
    })
    .catch(done)
}
