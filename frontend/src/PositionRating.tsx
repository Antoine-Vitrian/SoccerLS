import { ArrowDown } from 'lucide-react'
import { positionRating } from './positionFit'
import type { Player } from './types'
import './position-rating.css'

export default function PositionRating({
  player,
  assigned,
}: {
  player: Player
  assigned?: string | null
}) {
  const { overall, loss } = positionRating(player, assigned)
  const description = loss
    ? `${player.position} em ${assigned} · GER ${player.ability} → ${overall} · perda de ${loss} pontos`
    : `GER ${overall}${assigned ? ' · posição natural ' + assigned : ''}`
  return (
    <span
      className={`position-rating ${loss ? 'out-of-position' : ''}`}
      title={description}
      aria-label={description}
      data-overall={overall}
      data-loss={loss}
    >
      <b>{overall}</b>
      {loss > 0 && (
        <span className="position-loss">
          <ArrowDown size={12} aria-hidden="true" />
          <span>−{loss}</span>
        </span>
      )}
    </span>
  )
}
