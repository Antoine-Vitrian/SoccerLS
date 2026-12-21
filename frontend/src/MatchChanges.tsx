import { useState, useRef, useEffect } from 'react'
import { ArrowLeftRight, GripVertical, Play, Undo2, Check } from 'lucide-react'
import { Crest, Pitch } from './components'
import { attackStrategies, defenseStrategies } from './competitionUtils'
import type { Match, Bootstrap } from './types'
import useLineupDrag from './useLineupDrag'
import './match-management.css'
import PositionRating from './PositionRating'
import { positionRating } from './positionFit'
import TacticGuide from './TacticGuide'

export type MatchChangePayload = {
  team_id: number
  expected_minute: number
  formation: string
  mentality: string
  attack_strategy: string
  defense_strategy: string
  lineup: (string | null)[]
  manual_control: boolean
}

function initialTeam(match: Match, side: number): MatchChangePayload {
  const team = side === 0 ? match.home : match.away
  return {
    team_id: team.id,
    expected_minute: match.minute,
    formation: team.formation,
    mentality: team.mentality,
    attack_strategy: team.attack_strategy,
    defense_strategy: team.defense_strategy,
    lineup: Array.from(
      { length: 11 },
      (_, slot) => match.frame!.fields[side].find((p) => p.slot === slot)?.id ?? null,
    ),
    manual_control: true,
  }
}

export default function MatchChanges({
  match,
  formations,
  onApply,
  onCancel,
  resume,
  busy,
}: {
  match: Match
  formations: Bootstrap['formations']
  onApply: (payload: MatchChangePayload[]) => Promise<void>
  onCancel: () => void
  resume: boolean
  busy: boolean
}) {
  const panel = useRef<HTMLElement>(null)
  const [side, setSide] = useState(0)
  const [selected, setSelected] = useState<string | null>(null)
  const [error, setError] = useState('')
  const [history, setHistory] = useState(() => [[initialTeam(match, 0)], [initialTeam(match, 1)]])
  const drafts = history.map((h) => h.at(-1)!)
  const pending = drafts.filter((d, i) => JSON.stringify(d) !== JSON.stringify(history[i][0]))
  const draft = drafts[side]
  const { lineup, formation } = draft
  const teams = [match.home, match.away]
  const team = teams[side]
  const current = match.frame!.fields[side]
  const old = new Map(current.map((p) => [p.id, p]))
  const events = match.events.filter((e) => e.team_id === team.id)
  const made = events.filter((e) => e.type === 'substitution')
  const used = new Set([
    ...team.lineup,
    ...made.map((e) => e.player_id),
    ...events.filter((e) => ['red', 'injury'].includes(e.type)).map((e) => e.player_id),
  ])
  const incoming = lineup.filter((id) => id && !old.has(id)).length
  const bench = team.players
    .filter((p) => !lineup.includes(p.id) && (old.has(p.id) || !used.has(p.id)))
    .sort((a, b) => Number(old.has(b.id)) - Number(old.has(a.id)) || b.ability - a.ability)
  const field = lineup.flatMap((id, slot) =>
    id ? [{ id, slot, energy: old.get(id)?.energy ?? 100, yellow: old.get(id)?.yellow ?? 0 }] : [],
  )
  const selection = team.players.find((p) => p.id === selected)
  const selectedSlot = selected ? lineup.indexOf(selected) : -1
  const targetPosition =
    selectedSlot >= 0 ? formations[formation][selectedSlot].position : undefined
  if (targetPosition)
    bench.sort(
      (a, b) =>
        positionRating(b, targetPosition).overall - positionRating(a, targetPosition).overall,
    )
  useEffect(() => {
    panel.current?.scrollIntoView({ block: 'start' })
  }, [])
  function resetSelection() {
    setError('')
    setSelected(null)
  }
  function update(patch: Partial<MatchChangePayload>) {
    setHistory((h) =>
      h.map((items, i) => (i === side ? [...items, { ...draft, ...patch }] : items)),
    )
    resetSelection()
  }
  function exchange(a: string, b: string) {
    resetSelection()
    if (a === b) return
    if (!lineup.includes(a) && !lineup.includes(b)) {
      setSelected(b)
      return
    }
    const isKeeper = (id: string) => team.players.find((p) => p.id === id)?.position === 'GOL'
    if (isKeeper(a) !== isKeeper(b)) {
      setError('Troque o goleiro apenas por outro goleiro.')
      return
    }
    const next = lineup.map((id) => (id === a ? b : id === b ? a : id))
    if (made.length + next.filter((id) => id && !old.has(id)).length > 5) {
      setError('Limite de cinco substituições atingido. Você ainda pode trocar posições.')
      return
    }
    update({ lineup: next })
  }
  function choose(id: string | null) {
    if (busy) return
    if (!id) {
      setError('Uma expulsão não pode ser reposta.')
      return
    }
    setError('')
    if (selected) exchange(selected, id)
    else setSelected(id)
  }
  // Slots 0–10 are on the pitch, followed by the visible bench rows.
  const drag = useLineupDrag(team.players, (id, target) => {
    if (busy || target === 'bench') return
    const other = target < 11 ? lineup[target] : bench[target - 11]?.id
    if (other) exchange(id, other)
    else setError('Uma expulsão não pode ser reposta.')
  })
  async function apply() {
    setError('')
    try {
      await onApply(pending)
    } catch (e) {
      setError((e as Error).message)
    }
  }
  return (
    <section ref={panel} className="panel live-management" aria-label="Área técnica">
      <div className="technical-header">
        <div>
          <span className="eyebrow">JOGO PAUSADO · {match.minute}′</span>
          <h2>Área técnica</h2>
        </div>
        <div className="team-switch">
          {teams.map((t, i) => (
            <button
              key={t.id}
              type="button"
              aria-pressed={side === i}
              disabled={busy}
              className={side === i ? 'active' : ''}
              onClick={() => {
                setSide(i)
                resetSelection()
              }}
            >
              <Crest team={t} size={21} />
              <span>{t.name}</span>
              {pending.includes(drafts[i]) && <i aria-label="Alterações pendentes" />}
            </button>
          ))}
        </div>
      </div>
      <div className="live-management-layout">
        <div>
          <Pitch
            team={{ ...team, formation, lineup }}
            slots={formations[formation]}
            field={field}
            awayKit={side === 1}
            interactive
            selected={selected ? lineup.indexOf(selected) : null}
            onSlot={(index) => choose(lineup[index])}
            onPlayerPointerDown={busy ? undefined : drag.start}
            draggedId={drag.draggedId}
            dropSlot={drag.dropSlot}
          />
          <p className="technical-hint" role="status">
            <ArrowLeftRight size={15} />
            {selection
              ? selection.name + ' · Escolha com quem trocar.'
              : 'Arraste um reserva para o campo ou troque dois jogadores com dois toques.'}
          </p>
        </div>
        <div className="live-management-options">
          <div className="form-grid">
            {(
              [
                ['formation', 'Formação', Object.keys(formations)],
                ['mentality', 'Postura', ['Equilibrada', 'Ofensiva', 'Defensiva']],
                ['attack_strategy', 'Ataque', Object.keys(attackStrategies)],
                ['defense_strategy', 'Defesa', Object.keys(defenseStrategies)],
              ] as const
            ).map(([key, text, options]) => (
              <label key={key}>
                {text}
                <select
                  aria-label={text + ' durante a partida'}
                  disabled={busy}
                  value={draft[key]}
                  onChange={(e) => update({ [key]: e.target.value })}
                >
                  {options.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <div className="live-sub-summary">
            <strong>Banco de reservas</strong>
            <span>{made.length + incoming}/5 substituições</span>
          </div>
          <div className="live-sub-list">
            {bench.map((p, index) => (
              <button
                type="button"
                key={p.id}
                aria-pressed={selected === p.id}
                className={drag.dropSlot === index + 11 ? 'bench-target' : ''}
                data-lineup-slot={index + 11}
                disabled={busy}
                aria-label={'Escolher ' + p.name + ' para alteração'}
                onClick={() => choose(p.id)}
                onPointerDown={(e) => drag.start(p.id, e)}
              >
                <GripVertical size={15} />
                <b>{p.number}</b>
                <span>
                  <strong>{p.name}</strong>
                  <small>
                    {p.position} · GER <PositionRating player={p} assigned={targetPosition} />
                    {old.has(p.id) ? ' · Saída pendente' : ''}
                  </small>
                </span>
                <small>{old.get(p.id)?.energy ?? 100}%</small>
              </button>
            ))}
            {!bench.length && <p className="help-text">Não há reservas disponíveis.</p>}
          </div>
          <p className="help-text">
            A seta ao lado do GER indica a perda por atuar fora da posição. Ao aplicar, você assume
            as trocas da equipe até o fim do jogo. Lesões ainda podem gerar substituições
            automáticas.
          </p>
          <TacticGuide team={draft} />
        </div>
      </div>
      {drag.overlay}
      <div className="technical-footer">
        {error && (
          <div role="alert" className="error-banner">
            {error}
          </div>
        )}
        <div>
          <button
            type="button"
            className="button button-ghost button-small"
            disabled={busy}
            onClick={onCancel}
          >
            Cancelar
          </button>
          {history[side].length > 1 && (
            <button
              type="button"
              className="button button-ghost button-small"
              aria-label="Desfazer última alteração"
              disabled={busy}
              onClick={() => {
                setHistory((h) => h.map((items, i) => (i === side ? items.slice(0, -1) : items)))
                resetSelection()
              }}
            >
              <Undo2 size={15} />
              <span>Desfazer</span>
            </button>
          )}
          <button
            type="button"
            className="button button-primary button-small"
            disabled={busy || !pending.length}
            onClick={apply}
          >
            {resume ? <Play size={15} /> : <Check size={15} />}
            {busy ? 'Aplicando…' : resume ? 'Aplicar e continuar' : 'Aplicar alterações na partida'}
          </button>
        </div>
      </div>
    </section>
  )
}
