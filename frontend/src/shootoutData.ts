import type { Match } from './types'

export type ShootoutKick = {
  playerName: string
  scored: boolean
  scoreAfter: [number, number]
}

export type ShootoutRound = {
  home?: ShootoutKick
  away?: ShootoutKick
}

export function buildShootoutRounds(match: Match): ShootoutRound[] {
  const homeId = match.home.id
  let home = 0
  let away = 0
  const rounds: ShootoutRound[] = []

  for (const event of match.events) {
    if (event.type !== 'shootout_goal' && event.type !== 'shootout_miss') continue
    const side = event.team_id === homeId ? 0 : 1
    const scored = event.type === 'shootout_goal'
    if (scored) {
      if (side === 0) home += 1
      else away += 1
    }
    const kick: ShootoutKick = {
      playerName: event.player_name || 'Jogador',
      scored,
      scoreAfter: [home, away],
    }
    if (side === 0) {
      rounds.push({ home: kick })
      continue
    }
    const open = rounds[rounds.length - 1]
    if (open?.home && !open.away) open.away = kick
    else rounds.push({ away: kick })
  }
  return rounds
}

export function shootoutTotals(match: Match): [number, number] {
  if (match.frame?.shootout) return [match.frame.shootout[0], match.frame.shootout[1]]
  if (match.shootout_home !== null && match.shootout_away !== null) {
    return [match.shootout_home, match.shootout_away]
  }
  const rounds = buildShootoutRounds(match)
  if (!rounds.length) return [0, 0]
  const last = rounds[rounds.length - 1]
  const lastKick = last.away ?? last.home
  return lastKick?.scoreAfter ?? [0, 0]
}