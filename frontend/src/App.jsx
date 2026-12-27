import { useEffect, useState } from 'react'

async function getHistory(file, line, end) {
  const r = await fetch(`/verita-api/trace?file=${encodeURIComponent(file)}&line=${line}&end=${end}`)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.detail || 'Backend not reachable')
  return data.history
}

function Commits({ items }) {
  return (
    <ul>
      {items.map((c) => (
        <li key={c.commit}>
          <b>{c.author}</b>: {c.message}
          <div className="muted">{c.date}, commit {c.commit}</div>
          <pre style={{whiteSpace:"pre-wrap"}}>{c.diff}</pre>
        </li>
      ))}
    </ul>
  )
}

export default function App() {
  const [dark, setDark] = useState(false)
  const [click, setClick] = useState(null)
  const [reply, setReply] = useState('')
  const [history, setHistory] = useState([])
  const [values, setValues] = useState([])
  const [summary, setSummary] = useState('')

  // Clicks arrive from the test app through panel.js
  useEffect(() => {
    const onMessage = (event) => {
      if (event.source !== window.parent || event.data?.type !== 'verita:click') return
      setClick({ name: event.data.name, source: event.data.source, uses: event.data.uses })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

  useEffect(() => {
    setHistory([])
    setValues([])
    if (!click) return
    if (!click.source) {
      setReply('This element is not tagged')
      return
    }
    let current = true
    setReply('Connecting...')
    const [, file, line, end] = click.source.match(/^(.*):(\d+):(\d+)$/)
    const uses = JSON.parse(click.uses || '[]')
    Promise.all([
      getHistory(file, line, end),
      Promise.all(
        uses.map(async (u) => ({ ...u, history: await getHistory(file, u.line, u.end) })),
      ),
    ])
      .then(([elementHistory, valueHistory]) => {
        if (!current) return
        setReply(`${file.split('/').pop()}, lines ${line} to ${end}`)
        setHistory(elementHistory)
        setValues(valueHistory)
      })
      .catch((error) => current && setReply(error.message))

    return () => { current = false }
  }, [click])

  useEffect(() => {
    setSummary('')
    const commits = [
      ...history.map((c) => ({ ...c, about: 'this element' })),
      ...values.flatMap((v) => v.history.map((c) => ({ ...c, about: v.names.join(', ') }))),
    ].sort((a, b) => b.date.localeCompare(a.date))
    if (!commits.length) return

    let current = true
    setSummary('Thinking...')
    fetch('/verita-api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ commits }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => current && setSummary(d.summary))
      .catch(() => current && setSummary('AI summary not available'))

    return () => { current = false }
  }, [history, values])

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
        <h1>{click ? click.name : 'Click anything in your app'}</h1>
        {reply && <p className="summary">{reply}</p>}
        {history.length > 0 && <h2>This element</h2>}
        <Commits items={history} />

        {values.length > 0 && <h2>Values it uses</h2>}
        {values.map((v) => (
          <section key={`${v.line}:${v.end}`}>
            <h3>{v.names.join(', ')} (line {v.line})</h3>
            <Commits items={v.history} />
          </section>
        ))}
      </main>

      {
        summary && <p className='summary'>
          <b>AI summary:</b>
          {summary}
        </p>
      }
    </div>
  )
}
