import { useEffect, useState } from 'react'
import { api } from './api'
import { Crest } from './components'
import { matchMinute } from './MatchSymbols'
import type { Team } from './types'

export type LiveGame = {
  first_half_added?: number
  id: number
  league_id: number
  minute: number
  paused: number
  home_score: number
  away_score: number
  home: Team
  away: Team
  shootout: number[] | null
}
export default function CompactScoreboard({
  path,
  leagueId,
  scoreOffscreen,
  onOpen,
  broadcastScore,
}: {
  path: string
  leagueId: number | null
  scoreOffscreen: boolean
  onOpen: (id: number) => void
  broadcastScore?: LiveGame | null
}) {
  const [games, setGames] = useState<LiveGame[]>([])
  useEffect(() => {
    let active = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const data = await api<LiveGame[]>('/live-matches')
        if (active) setGames(data)
      } catch {}
      if (active) timer = setTimeout(poll, 1000)
    }
    poll()
    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [])
  const viewed = path.startsWith('match/')
    ? Number(path.split('/')[1])
    : Number(localStorage.getItem('soccerls-watched-match'))
  const game =
    (path.startsWith('match/') && broadcastScore?.id === viewed ? broadcastScore : null) ||
    games.find((g) => g.id === viewed) ||
    games.find((g) => g.league_id === leagueId) ||
    games[0]
  if (!game || (path === `match/${game.id}` && !scoreOffscreen)) return null
  return (
    <button
      className={`floating-score ${game.paused ? 'paused' : ''}`}
      onClick={() => onOpen(game.id)}
      aria-label={`Acompanhar ${game.home.name} ${game.home_score} a ${game.away_score} ${game.away.name}, ${matchMinute(game.minute, game.first_half_added)}`}
      title="Voltar à partida"
    >
      <Crest team={game.home} size={27} />
      <strong className="floating-score-result">
        {game.home_score}
        <i>:</i>
        {game.away_score}
        {game.shootout && (
          <small>
            ({game.shootout[0]}–{game.shootout[1]})
          </small>
        )}
      </strong>
      <Crest team={game.away} size={27} />
      <span className="floating-score-clock">
        <i />
        {game.shootout ? 'PEN' : matchMinute(game.minute, game.first_half_added)}
      </span>
    </button>
  )
}
