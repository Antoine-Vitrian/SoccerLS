import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { Sparkles, X } from 'lucide-react'
import { Shirt, teamKit } from './TeamKits'
import { positionRating } from './positionFit'
import type { Player, Team } from './types'
import './roles.css'

type Role = 'captain' | 'penalties' | 'free_kick' | 'corner'

const roles: { id: Role; title: string; badge: string; empty: string }[] = [
  { id: 'captain', title: 'Capitão', badge: 'C', empty: 'Escolher capitão' },
  { id: 'penalties', title: 'Pênaltis', badge: 'P', empty: 'Escolher batedores' },
  { id: 'free_kick', title: 'Falta', badge: 'F', empty: 'Escolher batedor' },
  { id: 'corner', title: 'Escanteio', badge: 'E', empty: 'Escolher batedor' },
]

function surname(name: string) {
  const parts = name.trim().split(/\s+/)
  return parts.length > 1 ? parts.slice(-1)[0] : name
}

function RoleKit({ team, player }: { team: Team; player: Player }) {
  const goalkeeper = player.position === 'GOL'
  return (
    <span
      className={`role-kit ${goalkeeper ? 'is-gk' : ''}`}
      style={{ ['--team-color' as string]: team.color }}
      aria-hidden="true"
    >
      {goalkeeper ? null : <Shirt kit={teamKit(team)} />}
      <b>{player.number}</b>
      {player.captain && <i className="role-armband">C</i>}
    </span>
  )
}

export default function LineupRoles({
  team,
  slots,
  disabled,
  onPlayers,
}: {
  team: Team
  slots: { position: string }[]
  disabled: boolean
  onPlayers: (players: Player[]) => void
}) {
  const [active, setActive] = useState<Role>('captain')
  const [drag, setDrag] = useState<{ id: string; x: number; y: number; over: Role | null } | null>(
    null,
  )
  const gesture = useRef<{
    id: string
    pointer: number
    startX: number
    startY: number
    active: boolean
  } | null>(null)
  const suppressClick = useRef(0)
  const assignRef = useRef<(role: Role, id: string, drop?: boolean) => void>(() => {})

  const captain = team.players.find((player) => player.captain)
  const freeKick = team.players.find((player) => player.free_kick_taker)
  const corner = team.players.find((player) => player.corner_taker)
  const penalties = [1, 2, 3].flatMap((order) => {
    const player = team.players.find((item) => item.penalty_order === order)
    return player ? [player] : []
  })
  const starters = team.lineup.flatMap((id, slot) => {
    const player = id ? team.players.find((item) => item.id === id) : undefined
    return player ? [{ player, slot }] : []
  })
  const hasRole = (player: Player) =>
    player.captain || !!player.penalty_order || !!player.free_kick_taker || !!player.corner_taker
  const benchRoles = team.players.filter((player) => hasRole(player) && !team.lineup.includes(player.id))
  const squad = [...starters, ...benchRoles.map((player) => ({ player, slot: -1 }))]
  const locked = disabled || (!starters.length && !squad.length)

  function penaltyOrder() {
    return [1, 2, 3].flatMap((order) => {
      const player = team.players.find((item) => item.penalty_order === order)
      return player ? [player.id] : []
    })
  }

  function writePenalties(ids: string[]) {
    onPlayers(
      team.players.map((player) => ({
        ...player,
        penalty_order: ids.indexOf(player.id) + 1,
      })),
    )
  }

  function assign(role: Role, id: string, drop = false) {
    if (locked) return
    if (role === 'penalties') {
      const current = penaltyOrder()
      if (!id) {
        writePenalties([])
        return
      }
      if (current.includes(id)) {
        if (drop) return
        writePenalties(current.filter((item) => item !== id))
        return
      }
      const next = current.length < 3 ? [...current, id] : [...current.slice(0, 2), id]
      writePenalties(next)
      return
    }
    const key =
      role === 'captain' ? 'captain' : role === 'free_kick' ? 'free_kick_taker' : 'corner_taker'
    onPlayers(team.players.map((player) => ({ ...player, [key]: player.id === id })))
  }
  assignRef.current = assign

  function choose(id: string) {
    assign(active, id)
  }

  function suggest() {
    if (locked || !starters.length) return
    const ranked = [...starters].sort((a, b) => {
      const keeper = Number(a.player.position === 'GOL') - Number(b.player.position === 'GOL')
      return (
        keeper ||
        positionRating(b.player, slots[b.slot]?.position).overall -
          positionRating(a.player, slots[a.slot]?.position).overall ||
        b.player.age - a.player.age
      )
    })
    const captainPick = ranked[0]?.player.id
    const penaltyPicks = ranked.slice(0, 3).map((item) => item.player.id)
    const freeKickPick = ranked[0]?.player.id
    const cornerPick = (ranked[1] || ranked[0])?.player.id
    onPlayers(
      team.players.map((player) => ({
        ...player,
        captain: player.id === captainPick,
        penalty_order: penaltyPicks.indexOf(player.id) + 1,
        free_kick_taker: player.id === freeKickPick,
        corner_taker: player.id === cornerPick,
      })),
    )
  }

  useEffect(() => {
    const roleAt = (x: number, y: number): Role | null => {
      const value = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-role-slot]')?.dataset
        .roleSlot
      return value === 'captain' || value === 'penalties' || value === 'free_kick' || value === 'corner'
        ? value
        : null
    }
    const move = (event: PointerEvent) => {
      const current = gesture.current
      if (!current || event.pointerId !== current.pointer) return
      current.active =
        current.active || Math.hypot(event.clientX - current.startX, event.clientY - current.startY) >= 6
      if (current.active) {
        event.preventDefault()
        setDrag({
          id: current.id,
          x: event.clientX,
          y: event.clientY,
          over: roleAt(event.clientX, event.clientY),
        })
      }
    }
    const finish = (event: PointerEvent, cancel = false) => {
      const current = gesture.current
      if (!current || event.pointerId !== current.pointer) return
      gesture.current = null
      setDrag(null)
      if (!current.active) return
      suppressClick.current = performance.now() + 350
      if (cancel) return
      const over = roleAt(event.clientX, event.clientY)
      if (!over) return
      assignRef.current(over, current.id, true)
      setActive(over)
    }
    const up = (event: PointerEvent) => finish(event)
    const cancel = (event: PointerEvent) => finish(event, true)
    const click = (event: MouseEvent) => {
      if (performance.now() < suppressClick.current) {
        suppressClick.current = 0
        event.preventDefault()
        event.stopPropagation()
      }
    }
    window.addEventListener('pointermove', move, { passive: false })
    window.addEventListener('pointerup', up)
    window.addEventListener('pointercancel', cancel)
    document.addEventListener('click', click, true)
    return () => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', up)
      window.removeEventListener('pointercancel', cancel)
      document.removeEventListener('click', click, true)
    }
  }, [])

  function startDrag(id: string, event: ReactPointerEvent<HTMLElement>) {
    if (locked || !event.isPrimary || event.button !== 0) return
    event.currentTarget.setPointerCapture(event.pointerId)
    gesture.current = {
      id,
      pointer: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      active: false,
    }
  }

  function ratingOf(player: Player) {
    const slot = team.lineup.indexOf(player.id)
    return positionRating(player, slot >= 0 ? slots[slot]?.position : player.position).overall
  }

  function positionOf(player: Player) {
    const slot = team.lineup.indexOf(player.id)
    return slot >= 0 ? slots[slot]?.position || player.position : player.position
  }

  const holderOf = (role: Role) =>
    role === 'captain' ? captain : role === 'free_kick' ? freeKick : role === 'corner' ? corner : undefined

  const activeInfo = roles.find((role) => role.id === active)!
  const dragged = drag ? team.players.find((player) => player.id === drag.id) : undefined
  const filled = (role: Role) => (role === 'penalties' ? penalties.length > 0 : !!holderOf(role))
  const outsideRole = (role: Role) =>
    role === 'penalties'
      ? penalties.some((player) => !team.lineup.includes(player.id))
      : !!holderOf(role) && !team.lineup.includes(holderOf(role)!.id)

  return (
    <section className="panel lineup-roles-panel" aria-labelledby="lineup-roles-title">
      <div className="roles-heading">
        <div>
          <span className="roles-eyebrow">Funções da equipe</span>
          <h2 id="lineup-roles-title">Capitão e bolas paradas</h2>
          <p>Escolha a função e toque no titular. Nos pênaltis, a ordem dos toques define a ordem das cobranças.</p>
        </div>
        <button
          type="button"
          className="button button-secondary button-small"
          disabled={locked || !starters.length}
          onClick={suggest}
        >
          <Sparkles size={15} />
          Sugerir funções
        </button>
      </div>

      <div className="roles-board">
        {roles.map((role) => {
          const player = holderOf(role.id)
          const outside = outsideRole(role.id)
          return (
            <div
              key={role.id}
              className={`role-slot role-slot-${role.id} ${active === role.id ? 'is-active' : ''} ${drag?.over === role.id ? 'is-drop' : ''} ${filled(role.id) ? 'is-filled' : ''} ${outside ? 'is-outside' : ''}`}
              data-role-slot={role.id}
            >
              <button
                type="button"
                className="role-slot-main"
                aria-label={role.title}
                aria-pressed={active === role.id}
                disabled={locked}
                onClick={() => setActive(role.id)}
              >
                <span className="role-slot-kicker">
                  <span className={`role-badge role-badge-${role.id}`}>{role.badge}</span>
                  {role.title}
                </span>
                {role.id === 'penalties' ? (
                  <span className="role-order">
                    {[1, 2, 3].map((order) => {
                      const taker = penalties[order - 1]
                      return (
                        <span key={order} className={`role-order-item ${taker ? 'is-filled' : ''}`}>
                          <em>{order}</em>
                          {taker ? (
                            <>
                              <RoleKit team={team} player={taker} />
                              <strong>{surname(taker.name)}</strong>
                              <small>{ratingOf(taker)}</small>
                            </>
                          ) : (
                            <strong className="role-order-empty">{order}º batedor</strong>
                          )}
                        </span>
                      )
                    })}
                  </span>
                ) : player ? (
                  <span className="role-slot-player">
                    <RoleKit team={team} player={player} />
                    <span className="role-slot-copy">
                      <strong>{player.name}</strong>
                      <small>
                        {positionOf(player)} · {ratingOf(player)} GER
                        {team.lineup.includes(player.id) ? '' : ' · fora da escalação'}
                      </small>
                    </span>
                  </span>
                ) : (
                  <span className="role-slot-empty">
                    <span className="role-empty-mark">{role.badge}</span>
                    <strong>{role.empty}</strong>
                  </span>
                )}
              </button>
              {filled(role.id) && (
                <button
                  type="button"
                  className="role-clear"
                  aria-label={`Limpar ${role.title.toLowerCase()}`}
                  disabled={locked}
                  onClick={() => assign(role.id, '')}
                >
                  <X size={13} />
                </button>
              )}
            </div>
          )
        })}
      </div>

      <div className="roles-squad">
        <div className="roles-squad-heading">
          <strong>
            {active === 'penalties'
              ? 'Toque nos batedores na ordem das cobranças'
              : `Escolha ${activeInfo.title === 'Capitão' ? 'o capitão' : active === 'free_kick' ? 'o batedor de falta' : 'o batedor de escanteio'}`}
          </strong>
          <span>
            {active === 'penalties'
              ? `${penalties.length}/3 escolhidos`
              : 'Titulares da escalação'}
          </span>
        </div>
        {squad.length ? (
          <div
            className="roles-squad-grid"
            role="listbox"
            aria-multiselectable={active === 'penalties'}
            aria-label={`Titulares para ${activeInfo.title}`}
          >
            {squad.map(({ player, slot }) => {
              const selected =
                active === 'penalties'
                  ? !!player.penalty_order
                  : holderOf(active)?.id === player.id
              const outside = slot < 0
              return (
                <button
                  key={player.id}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  aria-label={`${player.number} · ${player.name}${outside ? ' · fora da escalação' : ''}`}
                  className={`role-athlete ${selected ? 'is-selected' : ''} ${drag?.id === player.id ? 'is-dragging' : ''} ${outside ? 'is-outside' : ''}`}
                  disabled={locked}
                  onPointerDown={(event) => startDrag(player.id, event)}
                  onClick={() => choose(player.id)}
                >
                  <span className="role-athlete-top">
                    <b>{ratingOf(player)}</b>
                    <small>{positionOf(player)}</small>
                  </span>
                  <RoleKit team={team} player={player} />
                  <strong>{surname(player.name)}</strong>
                  <span className="role-athlete-tags">
                    {player.captain && <i className="tag-captain">C</i>}
                    {!!player.penalty_order && <i className="tag-penalty">P{player.penalty_order}</i>}
                    {player.free_kick_taker && <i className="tag-free">F</i>}
                    {player.corner_taker && <i className="tag-corner">E</i>}
                    {outside && <i className="tag-outside">Fora</i>}
                  </span>
                </button>
              )
            })}
          </div>
        ) : (
          <p className="roles-empty">Escale os titulares para definir as funções.</p>
        )}
      </div>

      {benchRoles.length > 0 && (
        <p className="help-text roles-note">
          Há função marcada em jogador fora da escalação titular. Escolha um titular para atualizar.
        </p>
      )}

      {dragged && drag
        ? createPortal(
            <div className="role-drag-ghost" style={{ left: drag.x, top: drag.y }} aria-hidden="true">
              <RoleKit team={team} player={dragged} />
              <span>{surname(dragged.name)}</span>
            </div>,
            document.body,
          )
        : null}
    </section>
  )
}
