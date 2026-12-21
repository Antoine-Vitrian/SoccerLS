import type { Team } from './types'

const DEF_POS = new Set(['GOL', 'ZAG', 'LE', 'LD'])
const MID_POS = new Set(['VOL', 'MC', 'MEI'])
const ATT_POS = new Set(['PE', 'PD', 'ATA'])

export function ratingColor(rating: number): string {
  if (!rating) return '#8ca5d4'
  if (rating >= 85) return '#34d399'
  if (rating >= 78) return '#a3e635'
  if (rating >= 70) return '#facc15'
  if (rating >= 60) return '#fb923c'
  return '#f87171'
}

export function ratingStars(rating: number): number {
  if (!rating) return 0
  if (rating >= 84) return 5
  if (rating >= 81) return 4.5
  if (rating >= 78) return 4
  if (rating >= 75) return 3.5
  if (rating >= 71) return 3
  if (rating >= 67) return 2.5
  if (rating >= 63) return 2
  if (rating >= 58) return 1.5
  return 1
}

export function sectorRatings(team: Team): { def: number; mid: number; att: number } {
  const starterIds = new Set(team.lineup.filter((id): id is string => !!id))
  const starters = team.players.filter((p) => starterIds.has(p.id))
  const pool = starters.length ? starters : team.players
  const avg = (set: Set<string>) => {
    const inPool = pool.filter((p) => set.has(p.position))
    const list = inPool.length ? inPool : team.players.filter((p) => set.has(p.position))
    if (!list.length) return 0
    return Math.round(list.reduce((sum, p) => sum + p.ability, 0) / list.length)
  }
  return { def: avg(DEF_POS), mid: avg(MID_POS), att: avg(ATT_POS) }
}

export function StarRating({ rating }: { rating: number }) {
  const stars = ratingStars(rating)
  return (
    <span
      className="star-rating"
      aria-label={`${stars.toFixed(1).replace('.', ',')} de 5 estrelas`}
      title={`${stars.toFixed(1).replace('.', ',')} de 5 estrelas`}
    >
      {[1, 2, 3, 4, 5].map((i) => {
        const fill = stars >= i ? 'full' : stars >= i - 0.5 ? 'half' : 'empty'
        const gradId = `star-half-${i}`
        return (
          <svg
            key={i}
            width="14"
            height="14"
            viewBox="0 0 24 24"
            aria-hidden="true"
            className={`star-icon star-${fill}`}
          >
            {fill === 'half' && (
              <defs>
                <linearGradient id={gradId}>
                  <stop offset="50%" stopColor="#fbbf24" />
                  <stop offset="50%" stopColor="#263759" />
                </linearGradient>
              </defs>
            )}
            <path
              d="M12 2.5l2.93 5.94 6.56.95-4.75 4.63 1.12 6.53L12 17.46l-5.86 3.09 1.12-6.53L2.51 9.39l6.56-.95L12 2.5z"
              fill={fill === 'full' ? '#fbbf24' : fill === 'half' ? `url(#${gradId})` : '#263759'}
              stroke={fill === 'empty' ? '#3d5380' : '#fbbf24'}
              strokeWidth="1.2"
            />
          </svg>
        )
      })}
    </span>
  )
}
