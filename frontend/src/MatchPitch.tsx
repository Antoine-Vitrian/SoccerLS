import { lazy, Suspense, useState } from 'react'
import { goalkeeperKit, teamKit } from './TeamKits'
import { matchColors } from './matchColors'
import PositionRating from './PositionRating'
import { ArrowLeftRight, ArrowUpRight, CircleDot, HeartPulse, LayoutGrid, Shield, X } from 'lucide-react'
import { positionLabel } from './competitionUtils'
import { PlayerNumberKit } from './PlayerNumberKit'
import './lineups-board.css'
import { Crest, Pitch } from './components'
import {
  CardIcon,
  FootballIcon,
  PlayerKit,
  PlayerMarkers,
  matchMinute,
  playerEvents,
} from './MatchSymbols'
import type { Bootstrap, Match, Player, Team } from './types'
const MatchRadar = lazy(() => import('./MatchRadar'))

function playerMatchKit(team: Team, player: Player, away: boolean) {
  return player.position === 'GOL' ? goalkeeperKit(team) : teamKit(team, away)
}

export function MatchPitch({
  match,
  formations,
  motion,
  setMotion,
}: {
  match: Match
  formations: Bootstrap['formations']
  motion: boolean
  setMotion: (v: boolean) => void
}) {
  const [selected, setSelected] = useState<{ team: Team; player: Player } | null>(null)
  const [view, setView] = useState<'radar' | 'formation'>('radar')
  const teams = [match.home, match.away]
  const colors = matchColors(match)
  const penalty = match.frame?.tracking?.penalty
  return (
    <section className="panel arena-panel">
      <div className="arena-heading">
        <div>
          <span className="eyebrow">DENTRO DAS QUATRO LINHAS</span>
          <h2>O jogo, de perto.</h2>
        </div>
        {!penalty && (
          <div className="pitch-view-switch" role="group" aria-label="Visualização do campo">
            <button type="button" aria-pressed={view === 'radar'} onClick={() => setView('radar')}>
              <CircleDot size={14} />
              Jogo 2D
            </button>
            <button
              type="button"
              aria-pressed={view === 'formation'}
              onClick={() => setView('formation')}
            >
              <LayoutGrid size={14} />
              Formação
            </button>
          </div>
        )}
      </div>
      <div className="arena-teams">
        {teams.map((t, i) => (
          <div key={t.id}>
            <Crest team={t} size={24} />
            <strong>{t.short_name}</strong>
            <span>{t.formation}</span>
            <i style={{ background: colors[i] }} />
          </div>
        ))}
      </div>
      {view === 'radar' || penalty ? (
        <Suspense fallback={<div className="loading-state">Preparando a transmissão 2D…</div>}>
          <MatchRadar
            motion={motion}
            setMotion={setMotion}
            match={match}
            formations={formations}
            onSelect={(team, player) => setSelected({ team, player })}
          />
        </Suspense>
      ) : (
        <>
          <div className="live-pitch" role="group" aria-label="Campo ao vivo com as duas equipes">
            <div className="live-pitch-lines">
              <i className="lp-half" />
              <i className="lp-circle" />
              <i className="lp-center" />
              <i className="lp-box lp-home" />
              <i className="lp-box lp-away" />
              <i className="lp-small lp-home" />
              <i className="lp-small lp-away" />
              <i className="lp-goal lp-home" />
              <i className="lp-goal lp-away" />
            </div>
            <span className="arena-pitch-label">
              SOCCERLS <i /> MATCHDAY
            </span>
            {teams.flatMap((team, side) => {
              const field =
                match.frame?.fields[side] ||
                team.lineup.flatMap((id, slot) =>
                  id ? [{ id, slot, energy: 100, yellow: 0 }] : [],
                )
              return field.map((entry) => {
                const p = team.players.find((p) => p.id === entry.id)
                const slot = formations[team.formation][entry.slot]
                if (!p || !slot) return null
                const x = side === 0 ? 5 + (100 - slot.y) * 0.405 : 95 - (100 - slot.y) * 0.405
                return (
                  <button
                    type="button"
                    className={`arena-player ${side === 0 ? 'arena-home' : 'arena-away'} ${selected?.team.id === team.id && selected.player.id === p.id ? 'chosen' : ''}`}
                    style={
                      {
                        '--px': `${x}%`,
                        '--py': `${side === 0 ? slot.x : 100 - slot.x}%`,
                        '--mobile-x': `${side === 0 ? slot.x : 100 - slot.x}%`,
                        '--mobile-y': `${side === 0 ? 50 + slot.y * 0.45 : 50 - slot.y * 0.45}%`,
                        '--player-color': team.color,
                      } as React.CSSProperties
                    }
                    key={`${team.id}-${p.id}`}
                    onClick={() => setSelected({ team, player: p })}
                    aria-label={`${p.name}, camisa ${p.number}, ${team.short_name}`}
                    title={`${p.name} · ${slot.position}`}
                  >
                    <PlayerKit
                      kit={playerMatchKit(team, p, side === 1)}
                      player={p}
                      color={team.color}
                      teamId={team.id}
                      events={match.events}
                    />
                    <strong>{p.name.split(' ').slice(-1)[0]}</strong>
                    <PositionRating player={p} assigned={slot.position} />
                    <span className="arena-energy" title={`Energia: ${entry.energy}%`}>
                      <i
                        style={{
                          width: `${entry.energy}%`,
                          background: entry.energy < 65 ? '#ffbd69' : team.color,
                        }}
                      />
                    </span>
                  </button>
                )
              })
            })}
          </div>
          <div className="pitch-key">
            <span>
              <FootballIcon size={13} />
              Gol
            </span>
            <span>
              <CardIcon size={12} />
              Amarelo
            </span>
            <span>
              <CardIcon red size={12} />
              Vermelho
            </span>
            <span>
              <ArrowLeftRight size={13} />
              Substituição
            </span>
            <span>
              <i className="key-energy" />
              Energia
            </span>
          </div>
        </>
      )}
      {selected && (
        <div className="selected-player-detail">
          <PlayerKit
            kit={playerMatchKit(
              selected.team,
              selected.player,
              selected.team.id === match.away.id,
            )}
            player={selected.player}
            color={selected.team.color}
            teamId={selected.team.id}
            events={match.events}
          />
          <div>
            <strong>{selected.player.name}</strong>
            <small>
              {selected.team.name} · {selected.player.position}
            </small>
            <PositionRating
              player={selected.player}
              assigned={(() => {
                const side = selected.team.id === match.home.id ? 0 : 1
                const team = side === 0 ? match.home : match.away
                const entry = match.frame?.fields[side].find((p) => p.id === selected.player.id)
                return entry ? formations[team.formation][entry.slot].position : undefined
              })()}
            />
            <p>{playerDescription(match, selected.team, selected.player)}</p>
          </div>
          <button
            className="icon-button"
            aria-label="Fechar detalhes do jogador"
            onClick={() => setSelected(null)}
          >
            <X size={16} />
          </button>
        </div>
      )}
    </section>
  )
}

function playerDescription(match: Match, team: Team, p: Player) {
  const info = playerEvents(match.events, team.id, p.id)
  const items = []
  if (info.goals.length)
    items.push(
      `${info.goals.length} gol(s): ${info.goals.map((e) => matchMinute(e.minute, e.first_half_added)).join(', ')}`,
    )
  if (info.yellow.length)
    items.push(
      `Amarelo: ${info.yellow.map((e) => matchMinute(e.minute, e.first_half_added)).join(', ')}`,
    )
  if (info.red) items.push(`Expulso: ${matchMinute(info.red.minute, info.red.first_half_added)}`)
  if (info.entered)
    items.push(`Entrou: ${matchMinute(info.entered.minute, info.entered.first_half_added)}`)
  if (info.left) items.push(`Saiu: ${matchMinute(info.left.minute, info.left.first_half_added)}`)
  if (info.injury)
    items.push(`Lesão: ${matchMinute(info.injury.minute, info.injury.first_half_added)}`)
  return items.join(' · ') || 'Nenhum gol, cartão ou substituição registrado para este atleta.'
}

function reservePlayers(match: Match, team: Team) {
  const starters = new Set(team.lineup.filter((id): id is string => !!id))
  return team.players.filter((p) => !starters.has(p.id))
}

function sortReservePlayers(players: Player[], match: Match, teamId: number) {
  return [...players].sort((a, b) => {
    const aIn = playerEvents(match.events, teamId, a.id).entered
    const bIn = playerEvents(match.events, teamId, b.id).entered
    if (aIn && !bIn) return -1
    if (!aIn && bIn) return 1
    if (aIn && bIn) return aIn.minute - bIn.minute || a.number - b.number
    return a.number - b.number
  })
}

function ReservePlayerRow({
  player,
  team,
  away,
  match,
}: {
  player: Player
  team: Team
  away: boolean
  match: Match
}) {
  const info = playerEvents(match.events, team.id, player.id)
  const label = positionLabel[player.position] || player.position
  return (
    <div className={`reserve-player-row ${away ? 'is-away' : 'is-home'}`}>
      <span className="reserve-kit-wrap">
        <PlayerNumberKit team={team} player={player} compact />
        <PlayerMarkers
          layout="stacked"
          playerId={player.id}
          teamId={team.id}
          events={match.events}
        />
      </span>
      <div className="reserve-player-copy">
        <strong>
          {player.name}
          {player.captain && <span className="captain-label">C</span>}
        </strong>
        <small>
          {label} · nº {player.number}
          {info.red ? ' · Expulso' : ''}
          {info.injury ? ' · Lesionado' : ''}
        </small>
      </div>
    </div>
  )
}

function ReserveBenchHead({ team, away }: { team: Team; away: boolean }) {
  return (
    <div className={`reserve-bench-column-head ${away ? 'is-away' : ''}`}>
      <Crest team={team} size={22} />
      <span>
        {team.short_name}
        <small>{team.formation}</small>
      </span>
    </div>
  )
}

export function MatchLineups({
  match,
  formations,
}: {
  match: Match
  formations: Bootstrap['formations']
}) {
  const teams = [match.home, match.away] as const
  return (
    <section className="panel broadcast-lineups">
      <div className="section-heading">
        <div>
          <h2>Os nomes do jogo</h2>
          <p>
            Titulares na posição em que começaram. Reservas abaixo: quem já entrou aparece no topo com
            o minuto.
          </p>
        </div>
        <Shield size={18} />
      </div>
      <div className="match-lineup-fields">
        {teams.map((team, index) => {
          const isHome = team.id === match.home_id
          return (
            <div
              key={team.id}
              className={`lineup-field-column ${isHome ? 'is-home' : 'is-away'}`}
            >
              <h3 className="lineup-field-heading">
                <Crest team={team} size={22} />
                <span>
                  {team.name} <small>{team.formation}</small>
                </span>
              </h3>
              <div className="lineup-field-pitch">
                <Pitch
                  team={team}
                  slots={formations[team.formation]}
                  field={match.frame?.fields[index]}
                  awayKit={index === 1}
                  starterLineup
                  showMatchStatus
                  matchEvents={match.events}
                  teamId={team.id}
                />
              </div>
            </div>
          )
        })}
      </div>
      <div className="broadcast-reserves-board">
        <h3>
          Banco de reservas
          <span>Gols e cartões seguem visíveis nas camisas</span>
        </h3>
        <div className="reserve-bench-columns">
          {teams.map((team, index) => {
            const away = index === 1
            const players = sortReservePlayers(reservePlayers(match, team), match, team.id)
            return (
              <div key={team.id} className={`reserve-bench-column ${away ? 'is-away' : 'is-home'}`}>
                <ReserveBenchHead team={team} away={away} />
                {players.length ? (
                  players.map((p) => (
                    <ReservePlayerRow
                      key={p.id}
                      player={p}
                      team={team}
                      away={away}
                      match={match}
                    />
                  ))
                ) : (
                  <p className="reserve-bench-empty">Todos os convocados estão em campo.</p>
                )}
              </div>
            )
          })}
        </div>
      </div>
      {teams.map(
        (team) =>
          !!team.unavailable?.length && (
            <div key={team.id} className="unavailable">
              <HeartPulse size={16} />
              <div>
                <strong>
                  Indisponíveis · {team.short_name}
                </strong>
                <p>{team.unavailable!.map((p) => p.name).join(', ')}</p>
              </div>
            </div>
          ),
      )}
    </section>
  )
}
