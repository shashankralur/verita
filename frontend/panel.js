// Side panel code for the frontend.

;(() => {
    const frame = document.createElement('iframe')
    frame.src = 'http://localhost:5173'
    frame.title = 'Verita'
    frame.style.cssText = 'position:fixed;top:0;right:0;width:340px;height:100vh;border:0;z-index:2147483647'
    document.body.append(frame)
    document.body.style.marginRight = '340px'
})()