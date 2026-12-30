import { useId, useState } from 'react'
import { Check, Pencil, X } from 'lucide-react'
import CountrySelect, { countryCode } from './CountrySelect'
import type { Team } from './types'
import './staff.css'

type StaffKey = 'coach' | 'assistant_coach'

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

const members: {
  key: StaffKey
  countryKey: 'coach_country' | 'assistant_coach_country'
  title: string
  badge: string
  placeholder: string
  countryPlaceholder: string
  assistant: boolean
}[] = [
  {
    key: 'coach',
    countryKey: 'coach_country',
    title: 'Técnico',
    badge: 'T',
    placeholder: 'Nome do técnico',
    countryPlaceholder: 'Selecione o país',
    assistant: false,
  },
  {
    key: 'assistant_coach',
    countryKey: 'assistant_coach_country',
    title: 'Auxiliar',
    badge: 'A',
    placeholder: 'Nome do auxiliar',
    countryPlaceholder: 'Selecione o país',
    assistant: true,
  },
]

export default function StaffCards({
  team,
  disabled,
  onChange,
  onPersist,
}: {
  team: Team
  disabled: boolean
  onChange: (value: Partial<Team>) => void
  onPersist?: (patch: Partial<Team>) => void | Promise<void>
}) {
  const [editing, setEditing] = useState<StaffKey | null>(null)
  const [draft, setDraft] = useState({ name: '', country: '' })

  function startEdit(member: (typeof members)[number]) {
    setDraft({
      name: team[member.key] || '',
      country: team[member.countryKey] || '',
    })
    setEditing(member.key)
  }

  function save(member: (typeof members)[number]) {
    const patch: Partial<Team> = {
      [member.key]: draft.name.trim(),
      [member.countryKey]: draft.country.trim(),
    }
    onChange(patch)
    setEditing(null)
    void onPersist?.(patch)
  }

  function cancel() {
    setEditing(null)
  }

  return (
    <div className="staff-board">
      {members.map((member) => {
        const isEditing = editing === member.key
        const name = team[member.key] || ''
        const country = team[member.countryKey] || ''
        const countryWithCode = country.trim()
          ? `${country.trim()}(${countryCode(country)})`
          : ''
        return (
          <article
            key={member.key}
            className={`staff-card ${member.assistant ? 'is-assistant' : ''} ${isEditing ? 'is-editing' : 'is-readonly'}`}
          >
            <div className="staff-body">
              <Suit assistant={member.assistant} />
              <div className="staff-copy">
                {isEditing ? (
                  <>
                    <div className="staff-row">
                      <span className="staff-kicker">
                        <span className="staff-badge">{member.badge}</span>
                        {member.title}
                      </span>
                      <div className="staff-head-actions">
                        <button
                          type="button"
                          className="staff-save-btn"
                          onClick={() => save(member)}
                        >
                          <Check size={13} strokeWidth={2.5} />
                          Salvar
                        </button>
                        <button type="button" className="staff-cancel-btn" onClick={cancel}>
                          <X size={13} />
                          Cancelar
                        </button>
                      </div>
                    </div>
                    <label className="staff-field">
                      <span>Nome</span>
                      <input
                        aria-label={`Nome do ${member.title.toLowerCase()}`}
                        value={draft.name}
                        maxLength={70}
                        placeholder={member.placeholder}
                        onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                      />
                    </label>
                    <label className="staff-field">
                      <span>País</span>
                      <CountrySelect
                        label={`País do ${member.title.toLowerCase()}`}
                        placeholder={member.countryPlaceholder}
                        value={draft.country}
                        required={false}
                        allowCustom={false}
                        onChange={(c) => setDraft((d) => ({ ...d, country: c }))}
                      />
                    </label>
                  </>
                ) : (
                  <div className="staff-row">
                    <p className="staff-line">
                      <span className="staff-kicker">
                        <span className="staff-badge">{member.badge}</span>
                        {member.title}
                      </span>
                      <span className="staff-sep" aria-hidden="true">
                        ·
                      </span>
                      <span className="staff-person">
                        {name.trim() ? (
                          <>
                            <span className="staff-name">{name.trim()}</span>
                            {countryWithCode ? (
                              <>
                                <span className="staff-dash" aria-hidden="true">
                                  -
                                </span>
                                <span className="staff-country">{countryWithCode}</span>
                              </>
                            ) : (
                              <>
                                <span className="staff-dash" aria-hidden="true">
                                  -
                                </span>
                                <span className="staff-country is-empty">País não informado</span>
                              </>
                            )}
                          </>
                        ) : countryWithCode ? (
                          <>
                            <span className="staff-name is-empty">Não cadastrado</span>
                            <span className="staff-dash" aria-hidden="true">
                              -
                            </span>
                            <span className="staff-country">{countryWithCode}</span>
                          </>
                        ) : (
                          <span className="staff-name is-empty">Não cadastrado</span>
                        )}
                      </span>
                    </p>
                    <button
                      type="button"
                      className="staff-edit-btn"
                      disabled={disabled}
                      aria-label={`Editar ${member.title.toLowerCase()}`}
                      onClick={() => startEdit(member)}
                    >
                      <Pencil size={14} />
                      Editar
                    </button>
                  </div>
                )}
              </div>
            </div>
          </article>
        )
      })}
    </div>
  )
}