import { useEffect, useState } from 'react'

async function request(url, options) {
  const r = await fetch(url, options)
  const data = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(data.detail || 'Backend not reachable')
  return data
}

const post = (url, body) =>
  request(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

// A source label looks like "/path/File.jsx:12:14"
function parts(source) {
  const [, file, line, end] = source.match(/^(.*):(\d+):(\d+)$/)
  return { file, line: Number(line), end: Number(end) }
}

export function Location({ source }) {
  const { file, line, end } = parts(source)
  return (
    <div className="chips">
      <span>{file.split('/').pop()}</span>
      <span>{line === end ? `line ${line}` : `lines ${line} to ${end}`}</span>
    </div>
  )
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

// Name, date and message come from Git. Only the summary comes from AI.
function Commit({ commit, auto }) {
  const [asked, setAsked] = useState(auto)
  const [summary, setSummary] = useState('')

  useEffect(() => {
    if (!asked || !commit.diff) return
    let current = true
    setSummary('Thinking...')
    post('/verita-api/explain', { diff: commit.diff })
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
        <details>
          <summary>Code change</summary>
          <Diff text={commit.diff} />
        </details>
      </div>
    </li>
  )
}

function History({ title, source }) {
  const [commits, setCommits] = useState(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let current = true
    const { file, line, end } = parts(source)
    request(`/verita-api/trace?file=${encodeURIComponent(file)}&line=${line}&end=${end}`)
      .then((d) => current && setCommits(d.history))
      .catch((e) => current && setError(e.message))
    return () => { current = false }
  }, [source])

  return (
    <section className="source">
      <h2>{title}</h2>
      <Location source={source} />
      {error && <p className="error">{error}</p>}
      {!error && !commits && <p className="muted">Reading Git history...</p>}
      {commits?.length === 0 && <p className="muted">No history found.</p>}
      <ul className="timeline">
        {commits?.map((c, i) => <Commit key={c.commit} commit={c} auto={i < 3} />)}
      </ul>
    </section>
  )
}

export function GitExplain({ used, defined }) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <button className="pill" onClick={() => setOpen(true)} disabled={open}>Git explain</button>
      {open && (
        <div style={{ flexBasis: '100%', order: 2 }}>
          {used && <History title="Where it is used" source={used} />}
          {defined && <History title={used ? 'Where it is defined' : 'Git history'} source={defined} />}
        </div>
      )}
    </>
  )
}

export function CodeExplain({ source }) {
  const [state, setState] = useState({})

  const run = () => {
    const element = parts(source)
    setState({ busy: true })
    console.log(`[Verita agent] asked about ${element.file}, lines ${element.line} to ${element.end}`)
    post('/verita-api/agent', element)
      .then((data) => {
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
    <>
      <button className="pill" onClick={run} disabled={state.busy || !!state.answer}>
        {state.busy ? 'AI is reading...' : 'Code explain'}
      </button>
      {(state.answer || state.error) && (
        <section className="source" style={{ flexBasis: '100%', order: 1 }}>
          <h2>Code explanation</h2>
          {state.error && <p className="error">{state.error}</p>}
          {state.answer && (
            <div className="card">
              <p className="ai"><b>AI explanation</b> {state.answer}</p>
              <div className="muted">{state.steps.join(' · ')}</div>
            </div>
          )}
        </section>
      )}
    </>
  )
}
