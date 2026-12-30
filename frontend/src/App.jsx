import { useEffect, useState } from 'react'
import { CodeExplain, GitExplain, Location } from './components.jsx'

// Loads on first open, then stays loaded while you switch tabs
function GitTab({ active, children }) {
  const [opened, setOpened] = useState(active)
  if (active && !opened) setOpened(true)
  return <div hidden={!active}>{opened && children}</div>
}

export default function App() {
  const [dark, setDark] = useState(false)
  const [click, setClick] = useState(null)
  const [tab, setTab] = useState('code')

  // Clicks arrive from the test app through panel.js
  useEffect(() => {
    let count = 0
    const onMessage = (event) => {
      if (event.source !== window.parent || event.data?.type !== 'verita:click') return
      setClick({ ...event.data, id: ++count })
      setTab('code') // Git is explained only when its tab is opened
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
        <button className="pill" onClick={toggleTheme}>{dark ? 'Light theme' : 'Dark theme'}</button>
      </header>

      <section className="vision">
        <strong>Our vision</strong>
        <p>Every part of an app can tell its own story: who built it, what changed and when.</p>
      </section>

      <main aria-live="polite">
        {!click && <div className="empty">Click anything in your app to see its story.</div>}
        {click && (
          <div key={click.id}>
            <h1>{click.name}</h1>
            <Location source={click.used || click.defined} />
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <CodeExplain source={click.used || click.defined} />
              <GitExplain used={click.used} defined={click.defined} />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
