import { useEffect, useState } from 'react'

export default function App() {
  const [dark, setDark] = useState(false)
  const [click, setClick] = useState(null)
  const [reply, setReply] = useState('')

  // Clicks arrive from the test app through panel.js
  useEffect(() => {
    const onMessage = (event) => {
      if (event.source !== window.parent || event.data?.type !== 'verita:click') return
      setClick({ name: event.data.name })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    if (!click) return
    let current = true
    setReply('Connecting...')
    fetch(`/verita-api/trace?name=${encodeURIComponent(click.name)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => current && setReply(d.message))
      .catch(() => current && setReply('Backend not reachable'))
    return () => { current = false }
  }, [click])

  const toggleTheme = () => {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'
    setDark(!dark)
  }

  return (
    <div className="panel">
      <header>
        <div className="brand"><i aria-hidden="true" />Verita</div>
        <button className="toggle" onClick={toggleTheme}>{dark ? 'Light theme' : 'Dark theme'}</button>
      </header>

      <section className="vision">
        <strong>Our vision</strong>
        <p>Every part of an app can tell its own story: who built it, what changed and when.</p>
      </section>

      <main aria-live="polite">
        <h1>{click ? click.name : 'Click a button in your app'}</h1>
        {reply && <p className="summary">{reply}</p>}
        <p className="muted">Git history will appear here in the next step.</p>
      </main>
    </div>
  )
}
