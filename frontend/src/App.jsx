import { useEffect, useState } from 'react'

// Made-up sample data. Real history will come from the backend later.
const ELEMENTS = {
  save: {
    label: 'Save changes',
    file: 'src/settings/SaveButton.jsx',
    line: 14,
    history: [
      { who: 'Rahul', what: 'Changed the colour to blue', when: '4 Nov 2026', id: 'a91f3c2' },
      { who: 'Priya', what: 'Created the button', when: '12 Mar 2026', id: '7be04d1' },
    ],
  },
  export: {
    label: 'Export report',
    file: 'src/reports/ExportButton.jsx',
    line: 22,
    history: [{ who: 'Anita', what: 'Created the button', when: '2 Jun 2026', id: 'c3d8e90' }],
  },
  remove: {
    label: 'Delete project',
    file: 'src/settings/DangerZone.jsx',
    line: 31,
    history: [
      { who: 'Anita', what: 'Added a confirm step', when: '9 Aug 2026', id: 'f25a7b4' },
      { who: 'Rahul', what: 'Created the button', when: '20 Jan 2026', id: '1e6c9aa' },
    ],
  },
}

export default function App() {
  const [id, setId] = useState('save')
  const [dark, setDark] = useState(false)
  const item = ELEMENTS[id]
  const latest = item.history[0]
  const [reply, setReply] = useState('')

  const toggleTheme = () => {
    document.documentElement.dataset.theme = dark ? 'light' : 'dark'
    setDark(!dark)
  }

  const target = (key) => ({
    className: `target ${key}${id === key ? ' on' : ''}`,
    'aria-pressed': id === key,
    onClick: () => setId(key),
  })

  useEffect(() => {
    let current = true;
    setReply("Connecting...")
    setTimeout(() => {
      fetch(`/api/trace/${id}`)
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((d) => current && setReply(d.message))
        .catch(() => current = false)
    }, 1000);
  }, [id])

  return (
    <div className="shell">
      <header>
        <div className="brand"><i aria-hidden="true" />Verita</div>
        <div className="tools">
          <span className="chip">Sample data</span>
          <button className="toggle" onClick={toggleTheme}>{dark ? 'Light theme' : 'Dark theme'}</button>
        </div>
      </header>

      <main>
        <section className="vision">
          <p>
            <strong>Our vision</strong>
            Every part of an app can tell its own story: who built it, what changed and when.
          </p>
        </section>
        <h1>Click any button to trace its history</h1>
        <div className="window">
          <div className="bar"><i /><i /><i /><span>Your app</span></div>
          <div className="app">
            <h2>Project settings</h2>
            <div className="field"><span>Project name</span><div>Apollo dashboard</div></div>
            <div className="row">
              <button {...target('save')}>{ELEMENTS.save.label}</button>
              <button {...target('export')}>{ELEMENTS.export.label}</button>
            </div>
            <hr />
            <button {...target('remove')}>{ELEMENTS.remove.label}</button>
          </div>
        </div>
      </main>

      <aside aria-live="polite">
        <div key={id} className="trace">
          <h2>{item.label}</h2>
          <code>{item.file}:{item.line}</code>
          <p className="summary">
            {reply}
            {/* {latest.who} made the latest change on {latest.when}: {latest.what.toLowerCase()}. */}
          </p>
          <ol>
            {item.history.map((c) => (
              <li key={c.id}>
                <span className="avatar" aria-hidden="true">{c.who[0]}</span>
                <div>
                  <b>{c.who}</b>
                  <p>{c.what}</p>
                  <small>{c.when}, commit <code>{c.id}</code></small>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </aside>
    </div>
  )
}
