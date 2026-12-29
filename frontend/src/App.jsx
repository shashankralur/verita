import { useEffect, useState } from 'react'
import { Agent, Places, RowData, Source } from './components.jsx'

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

  const does = click?.used?.does || click?.defined?.does
  const source = (click?.defined || click?.used)?.source
  const file = source?.replace(/:\d+:\d+$/, '')
  const props = click?.props && JSON.parse(click.props)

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
        {click && <h1>{click.name}</h1>}
        {does && (
          <div className="does">
            <b>What this does</b>
            <p>{does}</p>
          </div>
        )}
        {source && <Agent key={`agent-${click.id}`} source={source} />}
        {click?.row && click.defined && (
          <RowData
            key={`row-${click.id}`}
            file={click.defined.source.replace(/:\d+:\d+$/, '')}
            record={click.row}
          />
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
        {props && !click.used && (
          <Places
            key={`props-${click.id}`}
            title="Possible places it gets its values"
            url="/verita-api/props"
            body={{ file, ...props }}
          />
        )}
        {file && click.classes?.length > 0 && (
          <Places
            key={`styles-${click.id}`}
            title="Styles"
            url="/verita-api/styles"
            body={{ file, classes: click.classes }}
          />
        )}
      </main>
    </div>
  )
}
