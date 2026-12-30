import { Shirt, goalkeeperKit, teamKit } from './TeamKits'
import type { Player, Team } from './types'
import './roles.css'

export function PlayerNumberKit({
  team,
  player,
  compact,
}: {
  team: Team
  player: Player
  assigned?: string | null
  compact?: boolean
}) {
  const gk = player.position === 'GOL'
  const kit = gk ? goalkeeperKit(team) : teamKit(team)
  return (
    <span
      className={`role-kit roster-number-kit ${compact ? 'is-compact' : ''}`}
      aria-label={`Camisa ${player.number}`}
    >
      <Shirt kit={kit} />
      <b>{player.number}</b>
      {player.captain && <i className="role-armband">C</i>}
    </span>
  )
}