import { ArrowDown } from 'lucide-react'
import { positionRating } from './positionFit'
import { ratingColor } from './TeamRatings'
import type { Player } from './types'
import './position-rating.css'

export default function PositionRating({
  player,
  assigned,
  tone = 'pitch',
}: {
  player: Player
  assigned?: string | null
  tone?: 'pitch' | 'team'
}) {
  const { overall, loss } = positionRating(player, assigned)
  const description = loss
    ? `${player.position} em ${assigned} · GER ${player.ability} → ${overall} · perda de ${loss} pontos`
    : `GER ${overall}${assigned ? ' · posição natural ' + assigned : ''}`
  const color = ratingColor(overall)
  return (
    <span
      className={`position-rating ${tone === 'team' ? 'position-rating-team' : ''} ${loss ? 'out-of-position' : ''}`}
      title={description}
      aria-label={description}
      data-overall={overall}
      data-loss={loss}
      style={
        tone === 'team'
          ? ({
              color,
              ['--rating-color' as string]: color,
            } as React.CSSProperties)
          : undefined
      }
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
