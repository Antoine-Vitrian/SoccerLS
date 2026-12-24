import { Check, X } from 'lucide-react'
import { Crest } from './components'
import type { Match } from './types'
import { buildShootoutRounds, shootoutTotals } from './shootoutData'

function KickSide({ kick, side }: { kick?: { playerName: string; scored: boolean; scoreAfter: [number, number] }; side: 'home' | 'away' }) {
  if (!kick) return <div className={`shootout-kick shootout-kick-${side} shootout-kick-empty`} aria-hidden />
  const [home, away] = kick.scoreAfter
  return (
    <div className={`shootout-kick shootout-kick-${side}`}>
      <strong>{kick.playerName}</strong>
      <small>
        {kick.scored ? 'Gol' : 'Perdido'} ({home} - {away})
      </small>
    </div>
  )
}

function KickMark({ kick }: { kick?: { scored: boolean } }) {
  if (!kick) return <span className="shootout-mark shootout-mark-empty" aria-hidden />
  return (
    <span
      className={`shootout-mark ${kick.scored ? 'scored' : 'missed'}`}
      aria-label={kick.scored ? 'Convertida' : 'Perdida'}
    >
      {kick.scored ? <Check size={15} strokeWidth={3} /> : <X size={15} strokeWidth={3} />}
    </span>
  )
}

export default function ShootoutBoard({
  match,
  showWinner = true,
}: {
  match: Match
  showWinner?: boolean
}) {
  const rounds = buildShootoutRounds(match)
  const [homeScore, awayScore] = shootoutTotals(match)
  const hasShootout = match.events.some((e) => e.type === 'shootout_start')
  if (!hasShootout) return null

  const winner =
    match.winner_id === match.home.id
      ? match.home
      : match.winner_id === match.away.id
        ? match.away
        : null
  const decided = match.status === 'finished' && winner && match.shootout_home !== null

  return (
    <section className="shootout-board" aria-label="Disputa de pênaltis">
      <header className="shootout-board-head">
        <span className="shootout-board-eyebrow">Cobrança de pênaltis</span>
        {showWinner && decided ? (
          <h3 className="shootout-board-winner">{winner.name} venceu!!!</h3>
        ) : (
          <h3 className="shootout-board-title">Disputa de pênaltis</h3>
        )}
        <p className="shootout-board-score">
          {homeScore} - {awayScore}
        </p>
        <div className="shootout-board-crestline">
          <div>
            <Crest team={match.home} size={36} />
            <span className="shootout-team-name">{match.home.short_name}</span>
          </div>
          <div>
            <span className="shootout-team-name">{match.away.short_name}</span>
            <Crest team={match.away} size={36} />
          </div>
        </div>
      </header>

      <div className="shootout-board-body">
        {rounds.length ? (
          rounds.map((round, index) => (
            <div key={index} className="shootout-round">
              <KickSide kick={round.home} side="home" />
              <div className="shootout-round-marks">
                <KickMark kick={round.home} />
                <KickMark kick={round.away} />
              </div>
              <KickSide kick={round.away} side="away" />
            </div>
          ))
        ) : (
          <p className="shootout-board-waiting">A primeira cobrança está chegando.</p>
        )}
      </div>

      <footer className="shootout-board-foot">Primeiro chute: {match.home.name}</footer>
    </section>
  )
}