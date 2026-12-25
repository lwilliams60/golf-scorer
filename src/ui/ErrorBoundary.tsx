import { Component, type ReactNode } from 'react'

/** Shows a way back if a screen crashes, instead of a blank page. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() {
    return { failed: true }
  }
  // Moving to another screen gives the app another go.
  retry = () => this.state.failed && this.setState({ failed: false })
  componentDidMount() {
    window.addEventListener('hashchange', this.retry)
  }
  componentWillUnmount() {
    window.removeEventListener('hashchange', this.retry)
  }
  render() {
    if (!this.state.failed) return this.props.children
    return (
      <div className="screen">
        <header className="top">
          <h1>Something went wrong</h1>
        </header>
        <main className="pad">
          <p>This screen couldn't open. Scores you've already entered are saved on this phone.</p>
          <button className="primary block" onClick={() => window.location.reload()}>
            Try again
          </button>
          <button className="secondary block" onClick={() => window.location.replace('/')}>
            Go to Home
          </button>
        </main>
      </div>
    )
  }
}
