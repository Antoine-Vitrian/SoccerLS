import fit from '../../shared/position-fit.json'
import type { Player } from './types'

export function suitability(natural: string, assigned: string) {
  if (natural === assigned) return fit.natural
  if (natural === 'GOL' || assigned === 'GOL') return fit.goalkeeper
  const groups: Record<string, string> = fit.groups
  const from = groups[natural],
    to = groups[assigned]
  if (!from || !to) return fit.unrelated
  if (from === to) return fit.same_group
  return fit.related.some((group) => group.includes(from) && group.includes(to))
    ? fit.related_group
    : fit.unrelated
}

export function positionRating(
  player: Pick<Player, 'position' | 'ability'>,
  assigned?: string | null,
) {
  const factor = assigned ? suitability(player.position, assigned) : 1
  const overall = Math.max(1, Math.round(player.ability * factor))
  return { overall, loss: player.ability - overall }
}
