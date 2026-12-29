import { useEffect, useState } from 'react'

async function getHistory(file, line, end) {
  const r = await fetch(`/verita-api/trace?file=${encodeURIComponent(file)}&line=${line}&end=${end}`)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.detail || 'Backend not reachable')
  return data.history
}

function Diff({ text }) {
  return (
    <pre className="diff">
      {text.split('\n').map((line, i) => (
        <span key={i} className={line.startsWith('+') ? 'added' : 'removed'}>{line}</span>
      ))}
    </pre>
  )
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
    <li className="commit">
      <span className="avatar" aria-hidden="true">{commit.author[0].toUpperCase()}</span>
      <div className="card">
        <div className="who">
          <b>{commit.author}</b>
          <code>{commit.commit}</code>
        </div>
        <div className="muted">{commit.date}</div>
        <p>{commit.message}</p>
        {summary && <p className="ai"><b>AI summary</b> {summary}</p>}
        {!asked && commit.diff && (
          <button className="pill" onClick={() => setAsked(true)}>Explain</button>
        )}
        <details open={auto}>
          <summary>Code change</summary>
          <Diff text={commit.diff} />
        </details>
      </div>
    </li>
  )
}

function Timeline({ items }) {
  if (!items.length) return <p className="muted">No history found.</p>
  return (
    <ul className="timeline">
      {items.map((c, i) => <Commit key={c.commit} commit={c} auto={i === 0} />)}
    </ul>
  )
}

// Runs only when asked, because the agent takes a while
export function Agent({ source }) {
  const [state, setState] = useState({})
  const [, file, line, end] = source.match(/^(.*):(\d+):(\d+)$/)

  const run = () => {
    setState({ busy: true })
    console.log(`[Verita agent] asked about ${file}, lines ${line} to ${end}`)
    fetch('/verita-api/agent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file, line: Number(line), end: Number(end) }),
    })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(data.detail || 'AI agent not available')
        data.log.forEach((turn, i) =>
          console.log(`[Verita agent] turn ${i + 1}\nAI said: ${turn.ai}\nResult: ${turn.result}`),
        )
        console.log(`[Verita agent] final answer: ${data.answer}`)
        setState(data)
      })
      .catch((e) => {
        console.log(`[Verita agent] failed: ${e.message}`)
        setState({ error: e.message })
      })
  }

  return (
    <section className="source">
      <button className="pill" onClick={run} disabled={state.busy}>
        {state.busy ? 'AI is reading the code...' : 'Ask AI what this does'}
      </button>
      {state.error && <p className="error">{state.error}</p>}
      {state.answer && (
        <div className="card">
          <p className="ai"><b>AI explanation</b> {state.answer}</p>
          <div className="muted">
            {state.steps.length ? state.steps.join(' · ') : 'Used only the clicked lines'}
          </div>
        </div>
      )}
    </section>
  )
}

export function Source({ title, source }) {
  const [history, setHistory] = useState(null)
  const [error, setError] = useState('')
  const [, file, line, end] = source.match(/^(.*):(\d+):(\d+)$/)

  useEffect(() => {
    let current = true
    getHistory(file, line, end)
      .then((items) => current && setHistory(items))
      .catch((e) => current && setError(e.message))
    return () => { current = false }
  }, [file, line, end])

  return (
    <section className="source">
      <h2>{title}</h2>
      <div className="chips">
        <span>{file.split('/').pop()}</span>
        <span>{line === end ? `line ${line}` : `lines ${line} to ${end}`}</span>
      </div>
      {error && <p className="error">{error}</p>}
      {!error && !history && <p className="muted">Reading Git history...</p>}
      {history && <Timeline items={history} />}
    </section>
  )
}
