import { useId } from 'react'
import type { Team } from './types'
import './staff.css'

function Suit({ assistant = false }: { assistant?: boolean }) {
  const clip = useId()
  const body = 'M28 46 48 36h24l20 10 16 18-14 16-10-8v52H36V72l-10 8-14-16Z'
  return (
    <span className={`staff-suit ${assistant ? 'is-assistant' : ''}`} aria-hidden="true">
      <svg viewBox="8 32 104 96" fill="none">
        <defs>
          <clipPath id={clip}>
            <path d={body} />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clip})`}>
          {assistant ? (
            <>
              <path d="M20 30h80v100H20Z" fill="#8d96a8" />
              <path d="M48 36h24l-3 14H51Z" fill="#f4f6fb" />
              <path d="M48 36 60 50 72 36" stroke="#f4f6fb" strokeWidth="3" />
              <path d="M60 50v18" stroke="#d5dced" strokeWidth="2" />
              <circle cx="60" cy="56" r="1.8" fill="#f4f6fb" />
              <circle cx="60" cy="63" r="1.8" fill="#f4f6fb" />
              <path d="M20 52h100" stroke="#ffffff22" strokeWidth="2" />
            </>
          ) : (
            <>
              <path d="M20 30h80v100H20Z" fill="#1b2748" />
              <path d="M46 34h28l-6 70H52Z" fill="#f4f6fb" />
              <path d="M48 36 40 70 46 124H36V72Z" fill="#24325c" />
              <path d="M72 36 80 70 74 124h10V72Z" fill="#24325c" />
              <path d="M48 36 60 62 48 86 34 46Z" fill="#2c3b68" />
              <path d="M72 36 60 62 72 86 86 46Z" fill="#2c3b68" />
              <path d="M55 38h10l-1 7h-8Z" fill="#d62828" />
              <path d="M56 45h8l3 34-7 10-7-10Z" fill="#e23b3b" />
              <path d="M60 46v36" stroke="#9d1c1c" strokeWidth="1.6" />
            </>
          )}
        </g>
        <path d={body} stroke="#ffffff44" strokeWidth="2" />
      </svg>
    </span>
  )
}

export default function StaffCards({
  team,
  disabled,
  onChange,
}: {
  team: Team
  disabled: boolean
  onChange: (value: Partial<Team>) => void
}) {
  const staff = [
    {
      key: 'coach' as const,
      title: 'Técnico',
      badge: 'T',
      value: team.coach,
      placeholder: 'Quem comanda o time?',
      assistant: false,
    },
    {
      key: 'assistant_coach' as const,
      title: 'Auxiliar',
      badge: 'A',
      value: team.assistant_coach || '',
      placeholder: 'Quem auxilia o técnico?',
      assistant: true,
    },
  ]
  return (
    <div className="staff-board">
      {staff.map((member) => (
        <label key={member.key} className={`staff-card ${member.assistant ? 'is-assistant' : ''}`}>
          <span className="staff-kicker">
            <span className="staff-badge">{member.badge}</span>
            {member.title}
          </span>
          <span className="staff-body">
            <Suit assistant={member.assistant} />
            <span className="staff-copy">
              <input
                aria-label={member.title}
                value={member.value}
                maxLength={70}
                disabled={disabled}
                placeholder={member.placeholder}
                onChange={(e) => onChange({ [member.key]: e.target.value })}
              />
              <small>{member.assistant ? 'Comissão técnica' : 'Comando do time'}</small>
            </span>
          </span>
        </label>
      ))}
    </div>
  )
}
