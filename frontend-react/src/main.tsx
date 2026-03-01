import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './index.css'

class ErrorBoundary extends React.Component<{ children: React.ReactNode }, { error: string | null }> {
  constructor(props: { children: React.ReactNode }) {
    super(props)
    this.state = { error: null }
  }
  static getDerivedStateFromError(err: Error) {
    return { error: err.message }
  }
  render() {
    if (this.state.error) {
      return (
        <div style={{
          background: '#050505', color: '#FF2222', fontFamily: 'Roboto Mono, monospace',
          padding: 32, height: '100vh', display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 16,
        }}>
          <div style={{ fontSize: 24, fontWeight: 700, letterSpacing: 4 }}>⚠ RENDER HATASI</div>
          <div style={{ fontSize: 12, color: '#ff6666', maxWidth: 600, textAlign: 'center', wordBreak: 'break-all' }}>
            {this.state.error}
          </div>
          <button
            onClick={() => this.setState({ error: null })}
            style={{ background: '#1a0505', border: '1px solid #FF2222', color: '#FF2222', padding: '8px 24px', cursor: 'pointer', fontFamily: 'Roboto Mono' }}
          >
            YENİDEN DENE
          </button>
        </div>
      )
    }
    return this.props.children
  }
}

ReactDOM.createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
)
