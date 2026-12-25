import { photo } from './Photo'

/** The first thing a new or signed-out player sees. */
export function WelcomeScreen({ onStart, onJoin }: { onStart: () => void; onJoin: () => void }) {
  return (
    <main className="welcome" style={photo}>
      <div className="welcome-words">
        <strong>Golf Scorer</strong>
        <h1>Good company, honest scores</h1>
        <p>Scores, side games and stats for groups of 2 to 32.</p>
      </div>
      <div className="welcome-btns">
        <button className="primary" onClick={onStart}>
          Get started
        </button>
        <button className="plain" onClick={onJoin}>
          Join with code
        </button>
      </div>
    </main>
  )
}
