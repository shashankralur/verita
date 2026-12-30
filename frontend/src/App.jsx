import { useEffect, useState } from 'react'

export default function App() {
  const [dark, setDark] = useState(false)
  const [clicked, setClicked] = useState('')

  useEffect(() => {
    const onMessage = (event) => {
      if (event.source === window.parent && event.data?.type === 'verita:click') {
        setClicked(event.data.name)
      }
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
      <div>
        <h3>{clicked || 'Click anything in your app'}</h3>
      </div>
    </div>
  )
}
