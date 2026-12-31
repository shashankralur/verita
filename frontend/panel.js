// Side panel code for the frontend.

;(() => {
    const frame = document.createElement('iframe')
    frame.src = 'http://localhost:5173'
    frame.title = 'Verita'
    frame.style.cssText = 'position:fixed;top:0;right:0;width:340px;height:100vh;border:0;z-index:2147483647'
    document.body.append(frame)
    document.body.style.marginRight = '340px'
    document.addEventListener(
        'click',
        (event) => {
            const tag = event.target.tagName.toLowerCase()
            const own = [...event.target.childNodes].filter((n) => n.nodeType === Node.TEXT_NODE)
            const text = own.map((n) => n.textContent).join(' ').trim().slice(0,40)
            // const text = event.target.textContent.trim().slice(0,40) // this will detect the whole div content, not just the clicked element's text
            frame.contentWindow.postMessage(
                { type: 'verita:click', name: `<${tag}> ${text}` },
                'http://localhost:5173'
            )
        },
        true
    )
})()