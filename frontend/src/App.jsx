import { useEffect, useState } from 'react'
import { Agent, Source } from './components.jsx'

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
            <Agent source={click.used || click.defined} />
            {click.used && <Source title="Where it is used" source={click.used} />}
            {click.defined && (
              <Source title={click.used ? 'Where it is defined' : 'This element'} source={click.defined} />
            )}
          </div>
        )}
      </main>
    </div>
  )
}
