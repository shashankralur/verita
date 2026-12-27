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
      // const element = event.target.closest('[data-verita]')
      const button = event.target.closest('[data-verita]')
      if (button) {
        frame.contentWindow.postMessage(
          {
            type: 'verita:click',
            name: button.textContent.trim(),
            source: button.dataset.verita || null,
          },
          VERITA
        )
      }
    },
    true,
  )
})()
