import { useEffect, useState } from 'react'

export default function App() {
  const [dark, setDark] = useState(false)
  const [click, setClick] = useState(null)
  const [reply, setReply] = useState('')
  const [history, setHistory] = useState([])

  // Clicks arrive from the test app through panel.js
  useEffect(() => {
    const onMessage = (event) => {
      if (event.source !== window.parent || event.data?.type !== 'verita:click') return
      // setClick({ name: event.data.name })
      setClick({ name: event.data.name, source: event.data.source })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    setHistory([])
    if (!click) return
    if (!click.source) {
      setReply('This button is not tagged')
      return
    }
    let current = true
    setReply('Connecting...')
    const [file, line] = click.source.split(':')
    fetch(`/verita-api/trace?file=${encodeURIComponent(file)}&line=${line}`)
      .then(async (r) => {
        const data = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(data.detail || 'Backend not reachable')
        if (!current) return
        setReply(`${data.file}, line ${data.line}`)
        setHistory(data.history)
      })
      .catch((error) => current && setReply(error.message))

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
        <p className="muted">
          <ul>
            {
              history.map((c) => (
                <li key={c.commit}>
                  <b>{c.author}</b>: {c.message}
                  <div className="muted">
                    {c.date}, commit {c.commit}
                  </div>
                </li>
              ))
            }
          </ul>
        </p>
      </main>
    </div>
  )
}
