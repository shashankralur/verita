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

export function RowData({ file, record }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    fetch('/verita-api/row', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ file, record }),
    })
      .then(async (r) => {
        const data = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(data.detail || 'Backend not reachable')
        if (current) setResult(data)
      })
      .catch((e) => current && setError(e.message))
    return () => { current = false }
  }, [file, record])

  return (
    <section className="source">
      <h2>This row’s data</h2>
      {error && <p className="error">{error}</p>}
      {!error && !result && <p className="muted">Looking for this row in your code...</p>}
      {result?.note && <p className="muted">{result.note}</p>}
      {result?.history && (
        <>
          <div className="chips">
            <span>{result.file}</span>
            <span>{result.line === result.end ? `line ${result.line}` : `lines ${result.line} to ${result.end}`}</span>
          </div>
          <Timeline items={result.history} />
          {result.removed.length > 0 && <h3>Rows removed from this file</h3>}
          {result.removed.map((r) => (
            <p key={`${r.commit}-${r.id}`} className="error">
              <b>id {r.id}</b> removed by {r.author} on {r.date} ({r.commit})
            </p>
          ))}
        </>
      )}
    </section>
  )
}

// Extra places found by searching the code: where props are passed, and CSS rules
export function Places({ title, url, body }) {
  const [places, setPlaces] = useState([])
  const [error, setError] = useState('')
  const request = JSON.stringify(body)

  useEffect(() => {
    let current = true
    fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: request })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((d) => current && setPlaces(d.places))
      .catch(() => current && setError('Could not search the code'))
    return () => { current = false }
  }, [url, request])

  if (!places.length && !error) return null
  return (
    <section className="source">
      <h2>{title}</h2>
      {error && <p className="error">{error}</p>}
      {places.map((p) => (
        <div key={`${p.title}:${p.file}:${p.line}`}>
          <h3><code>{p.title}</code> in {p.file}, line {p.line}</h3>
          {p.error ? <p className="error">{p.error}</p> : <Timeline items={p.history} />}
        </div>
      ))}
    </section>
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

export function Source({ title, info }) {
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [, file, line, end] = info.source.match(/^(.*):(\d+):(\d+)$/)

  useEffect(() => {
    let current = true
    const uses = JSON.parse(info.uses || '[]')
    Promise.all([
      getHistory(file, line, end),
      Promise.all(uses.map(async (u) => ({ ...u, history: await getHistory(u.file || file, u.line, u.end) }))),
    ])
      .then(([history, values]) => current && setResult({ history, values }))
      .catch((e) => current && setError(e.message))
    return () => { current = false }
  }, [file, line, end, info.uses])

  return (
    <section className="source">
      <h2>{title}</h2>
      <div className="chips">
        <span>{file.split('/').pop()}</span>
        <span>{line === end ? `line ${line}` : `lines ${line} to ${end}`}</span>
        {info.owner && <span>{info.owner}</span>}
      </div>
      {error && <p className="error">{error}</p>}
      {!error && !result && <p className="muted">Reading Git history...</p>}
      {result && (
        <>
          <Timeline items={result.history} />
          {result.values.map((v) => (
            <div key={`${v.file}:${v.line}:${v.end}`}>
              <h3>Value <code>{v.names.join(', ')}</code> {v.file && `in ${v.file.split('/').pop()}`}</h3>
              <Timeline items={v.history} />
            </div>
          ))}
        </>
      )}
    </section>
  )
}
