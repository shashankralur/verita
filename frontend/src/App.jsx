import { useEffect, useState } from 'react'

async function getHistory(file, line, end) {
  const r = await fetch(`/verita-api/trace?file=${encodeURIComponent(file)}&line=${line}&end=${end}`)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.detail || 'Backend not reachable')
  return data.history
}

function Commit({ commit, auto }) {
  const [asked, setAsked] = useState(auto)
  const [summary, setSummary] = useState('')

  useEffect(() => {
    if (!asked || !commit.diff) return
    let current = true
    setSummary('Thinking...')
    fetch('/verita-api/explain', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ diff: commit.diff }),
    })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => current && setSummary(d.summary))
      .catch(() => current && setSummary('AI summary not available'))
    return () => { current = false }
  }, [asked, commit.diff])

  return (
    <li>
      <b>{commit.author}</b>
      <div className="muted">{commit.date}, commit {commit.commit}</div>
      {summary && <p className="summary"><b>AI summary:</b> {summary}</p>}
      {!asked && commit.diff && <button className="toggle" onClick={() => setAsked(true)}>Explain</button>}
      <pre style={{ whiteSpace: 'pre-wrap' }}>{commit.diff}</pre>
      <div className="muted">Commit message (whole commit): {commit.message}</div>
    </li>
  )
}

function Commits({ items }) {
  // Only the newest change is explained automatically, to keep the model fast
  return (
    <ul>
      {items.map((c, index) => (
        <Commit key={c.commit} commit={c} auto={index === 0} />
      ))}
    </ul>
  )
}

function Source({ title, info }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [, file, line, end] = info.source.match(/^(.*):(\d+):(\d+)$/)

  useEffect(() => {
    let current = true
    const uses = JSON.parse(info.uses || '[]')
    Promise.all([
      getHistory(file, line, end),
      Promise.all(uses.map(async (u) => ({ ...u, history: await getHistory(file, u.line, u.end) }))),
    ])
      .then(([history, values]) => current && setResult({ history, values }))
      .catch((e) => current && setError(e.message))
    return () => { current = false }
  }, [file, line, end, info.uses])

  return (
    <section>
      <h2>{title}</h2>
      <p className="summary">
        {file.split('/').pop()}, lines {line} to {end}
        {info.owner && `, in ${info.owner}`}
      </p>
      {error && <p>{error}</p>}
      {!error && !result && <p>Reading Git history...</p>}
      {result && (
        <>
          <Commits items={result.history} />
          {result.values.map((v) => (
            <div key={`${v.line}:${v.end}`}>
              <h3>Value: {v.names.join(', ')} (line {v.line})</h3>
              <Commits items={v.history} />
            </div>
          ))}
        </>
      )}
    </section>
  )
}

export default function App() {
  const [dark, setDark] = useState(false)
  const [click, setClick] = useState(null)

  // Clicks arrive from the test app through panel.js
  useEffect(() => {
    let count = 0
    const onMessage = (event) => {
      if (event.source !== window.parent || event.data?.type !== 'verita:click') return
      setClick({ ...event.data, id: ++count })
    }
    window.addEventListener('message', onMessage)
    return () => window.removeEventListener('message', onMessage)
  }, [])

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
        {(click?.used?.does || click?.defined?.does) && (
          <p className="summary">
            <b>What this does:</b> {click.used?.does || click.defined.does}
          </p>
        )}
        {click?.used && (
          <Source key={`used-${click.id}`} title="Where it is used" info={click.used} />
        )}
        {click?.defined && (
          <Source
            key={`defined-${click.id}`}
            title={click.used ? 'Where it is defined' : 'This element'}
            info={click.defined}
          />
        )}
      </main>
    </div>
  )
}
