import type { Team } from './types'

export const lanes = ['Esquerda', 'Centro', 'Direita'] as const
export type Lane = 0 | 1 | 2
export type Side = 'user' | 'cpu'
export type DuelKick = {
  side: Side
  player: string
  shot: Lane
  dive: Lane
}

export function keeperFor(team: Team) {
  const keepers = team.players.filter((p) => p.position === 'GOL')
  return keepers.find((p) => team.lineup.includes(p.id)) ?? keepers[0]
}

export function takersFor(team: Team) {
  return team.players
    .filter((p) => p.position !== 'GOL')
    .sort(
      (a, b) =>
        (a.penalty_order || Infinity) - (b.penalty_order || Infinity) ||
        Number(team.lineup.includes(b.id)) - Number(team.lineup.includes(a.id)) ||
        b.ability - a.ability,
    )
}

export function compatible(a: Team, b: Team) {
  return a.id !== b.id && !a.players.some((p) => b.players.some((other) => p.id === other.id))
}

export function tally(kicks: DuelKick[], side: Side) {
  const attempts = kicks.filter((kick) => kick.side === side)
  return {
    goals: attempts.filter((kick) => kick.shot !== kick.dive).length,
    taken: attempts.length,
  }
}

export function winner(kicks: DuelKick[]): Side | null {
  const user = tally(kicks, 'user')
  const cpu = tally(kicks, 'cpu')
  if (user.taken <= 5 && cpu.taken <= 5) {
    if (user.goals > cpu.goals + 5 - cpu.taken) return 'user'
    if (cpu.goals > user.goals + 5 - user.taken) return 'cpu'
  } else if (user.taken === cpu.taken && user.goals !== cpu.goals) {
    return user.goals > cpu.goals ? 'user' : 'cpu'
  }
  return null
}

// As the keeper, the computer sometimes anticipates a previously used target.
export function computerLane(side: Side, kicks: DuelKick[]): Lane {
  const shots = kicks.filter((kick) => kick.side === 'user').slice(-3)
  if (side === 'user' && shots.length && Math.random() < 0.35) {
    return shots[Math.floor(Math.random() * shots.length)].shot
  }
  return Math.floor(Math.random() * lanes.length) as Lane
}
