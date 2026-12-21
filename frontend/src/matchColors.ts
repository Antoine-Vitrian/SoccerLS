import type { Match } from './types'
import { teamKit } from './TeamKits'

export function matchColors(match: Pick<Match, 'home' | 'away'>): [string, string] {
  const rgb = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
  const light = (color: string) => rgb(color).reduce((sum, value) => sum + value, 0) / 3
  let home = teamKit(match.home).primary
  let away = teamKit(match.away, true).primary
  if (light(home) < 75) home = '#7bbdff'
  if (light(away) < 75) away = '#ffba68'
  if (rgb(home).reduce((sum, value, index) => sum + Math.abs(value - rgb(away)[index]), 0) < 200)
    away = rgb(home)[2] > rgb(home)[0] ? '#ffba68' : '#73c6ff'
  return [home, away]
}
