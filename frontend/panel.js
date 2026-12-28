;(() => {
  const VERITA = 'http://localhost:5173'

  const frame = document.createElement('iframe')
  frame.src = VERITA
  frame.title = 'Verita'
  frame.style.cssText =
    'position:fixed;top:0;right:0;width:340px;height:100vh;border:0;border-left:3px solid #0077be;' +
    'background:#fff;box-shadow:-12px 0 40px rgba(0,90,150,.16);z-index:2147483647'
  document.body.append(frame)
  document.body.style.marginRight = '340px'

  document.addEventListener(
    'click',
    (event) => {
      const element = event.target.closest('[data-verita], [data-verita-used]')
      if (!element) return
      const tag = element.tagName.toLowerCase()
      const text = element.textContent.trim().slice(0, 40)
      const data = element.dataset
      const defined = data.verita && {
        source: data.verita, owner: data.veritaOwner, uses: data.veritaUses, does: data.veritaDoes,
      }

      // The usage label sits on the component's outer element, so look upwards,
      // but only while we stay inside the file that defines the clicked element
      const file = (value) => value?.replace(/:\d+:\d+$/, '')
      let node = element
      while (node && !node.dataset.veritaUsed && file(node.dataset.verita) === file(data.verita)) {
        node = node.parentElement
      }
      const usage = node?.dataset.veritaUsed && {
        source: node.dataset.veritaUsed,
        owner: node.dataset.veritaUsedOwner,
        uses: node.dataset.veritaUsedUses,
        does: node.dataset.veritaUsedDoes,
      }

      // The nearest row data, if the element was drawn by items.map()
      let row
      for (let n = element; n && !row; n = n.parentElement) {
        try {
          const value = JSON.parse(n.dataset.veritaRow)
          if (value && typeof value === 'object' && !Array.isArray(value)) row = value
        } catch {
          // no row data on this element
        }
      }

      frame.contentWindow.postMessage(
        { type: 'verita:click', name: `<${tag}> ${text}`, defined, used: usage, row,
          props: data.veritaProps, classes: [...element.classList] },
        VERITA,
      )
    },
    true,
  )
})()
