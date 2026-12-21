import { useId, useState } from 'react'
import { Check } from 'lucide-react'
import type { Kit, Team } from './types'
import './kits.css'

export const kitDesigns: { id: Kit['design']; name: string }[] = [
  { id: 'plain', name: 'Lisa' },
  { id: 'stripes', name: 'Listras verticais' },
  { id: 'hoops', name: 'Listras horizontais' },
  { id: 'sash', name: 'Faixa diagonal' },
  { id: 'half', name: 'Meio a meio' },
  { id: 'quarters', name: 'Quadriculada' },
  { id: 'chest', name: 'Faixa no peito' },
  { id: 'chevron', name: 'Em V' },
  { id: 'pinstripes', name: 'Listras finas' },
  { id: 'sleeves', name: 'Mangas contrastantes' },
]

export function teamKit(team: Pick<Team, 'color' | 'home_kit' | 'away_kit'>, away = false): Kit {
  return (
    (away ? team.away_kit : team.home_kit) || {
      design: 'plain',
      primary: away ? '#ffffff' : team.color,
      secondary: away ? team.color : '#ffffff',
      accent: '#14213d',
    }
  )
}

const outline = 'M30 16 51 8Q60 23 69 8L90 16 116 40 100 62 88 53V132H32V53L20 62 4 40Z'

export function Shirt({ kit }: { kit: Kit }) {
  const clip = useId()
  return (
    <svg className="uniform-shirt" viewBox="0 0 120 144" fill="none" aria-hidden="true">
      <defs>
        <clipPath id={clip}>
          <path d={outline} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <path d={outline} fill={kit.primary} />
        <g fill={kit.secondary}>
          {kit.design === 'stripes' &&
            [36, 56, 76].map((x) => <rect key={x} x={x} y="0" width="10" height="144" />)}
          {kit.design === 'hoops' &&
            [32, 60, 88, 116].map((y) => <rect key={y} x="0" y={y} width="120" height="13" />)}
          {kit.design === 'sash' && <path d="M10 112 103 0H125L27 144Z" />}
          {kit.design === 'half' && <rect x="60" y="0" width="60" height="144" />}
          {kit.design === 'quarters' && (
            <>
              <rect x="60" y="0" width="60" height="72" />
              <rect x="0" y="72" width="60" height="72" />
            </>
          )}
          {kit.design === 'chest' && <rect x="0" y="48" width="120" height="26" />}
          {kit.design === 'chevron' && <path d="M0 24 60 56 120 24V43L60 75 0 43Z" />}
          {kit.design === 'pinstripes' &&
            [35, 45, 55, 65, 75, 85].map((x) => (
              <rect key={x} x={x} y="0" width="2" height="144" />
            ))}
          {kit.design === 'sleeves' && (
            <>
              <path d="M0 0H32V144H0Z" />
              <path d="M88 0H120V144H88Z" />
            </>
          )}
        </g>
        <path
          d="M48 8Q60 31 72 8M5 42 21 58M99 58 115 42M32 129H88"
          stroke={kit.accent}
          strokeWidth="5"
        />
        <path d="m75 35 7 2v7l-7 5-7-5v-7Z" fill={kit.accent} stroke={kit.secondary} />
        <path d="M34 56V127M86 56V127" stroke="#000" strokeOpacity=".1" />
      </g>
      <path d={outline} stroke="currentColor" strokeOpacity=".25" strokeWidth="1.5" />
    </svg>
  )
}

export default function TeamKits({
  team,
  onChange,
}: {
  team: Team
  onChange: (value: Partial<Team>) => void
}) {
  const [away, setAway] = useState(false)
  const kit = teamKit(team, away)
  const update = (value: Partial<Kit>) =>
    onChange({ [away ? 'away_kit' : 'home_kit']: { ...kit, ...value } })
  return (
    <section className="panel team-kits">
      <div className="section-heading">
        <div>
          <h2>Uniformes do time</h2>
          <p>Escolha o modelo e as cores de cada camisa.</p>
        </div>
      </div>
      <div className="kit-switch" role="group" aria-label="Escolher uniforme">
        {[false, true].map((isAway) => (
          <button
            type="button"
            key={String(isAway)}
            aria-pressed={away === isAway}
            onClick={() => setAway(isAway)}
          >
            <Shirt kit={teamKit(team, isAway)} />
            <span>
              <strong>Uniforme {isAway ? '2' : '1'}</strong>
              <small>{isAway ? 'Reserva' : 'Titular'}</small>
            </span>
            {away === isAway && <Check size={16} />}
          </button>
        ))}
      </div>
      <div className="kit-workspace">
        <div className="kit-preview">
          <Shirt kit={kit} />
          <strong>{team.short_name || 'SEU TIME'}</strong>
          <span>
            Uniforme {away ? '2' : '1'} · {kitDesigns.find((d) => d.id === kit.design)?.name}
          </span>
        </div>
        <div className="kit-options">
          <div
            className="kit-models"
            role="group"
            aria-label={`Modelos do uniforme ${away ? '2' : '1'}`}
          >
            {kitDesigns.map((design) => (
              <button
                type="button"
                key={design.id}
                aria-pressed={kit.design === design.id}
                onClick={() => update({ design: design.id })}
              >
                <Shirt kit={{ ...kit, design: design.id }} />
                <span>{design.name}</span>
              </button>
            ))}
          </div>
          <div className="kit-colors">
            {(
              [
                { key: 'primary', label: 'Cor principal' },
                { key: 'secondary', label: 'Cor secundária' },
                { key: 'accent', label: 'Gola e detalhes' },
              ] as const
            ).map(({ key, label }) => (
              <label key={key}>
                {label}
                <div className="color-input">
                  <input
                    type="color"
                    aria-label={`${label} do uniforme ${away ? '2' : '1'}`}
                    value={kit[key]}
                    onChange={(e) => update({ [key]: e.target.value })}
                  />
                  <span>{kit[key].toUpperCase()}</span>
                </div>
              </label>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
