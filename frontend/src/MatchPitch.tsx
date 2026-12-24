import { lazy, Suspense, useState } from 'react'
import { teamKit } from './TeamKits'
import { matchColors } from './matchColors'
import PositionRating from './PositionRating'
import { ArrowLeftRight, CircleDot, HeartPulse, LayoutGrid, Shield, X } from 'lucide-react'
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
                      kit={teamKit(team, side === 1)}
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
            kit={teamKit(selected.team, selected.team.id === match.away.id)}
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

export function MatchLineups({
  match,
  formations,
}: {
  match: Match
  formations: Bootstrap['formations']
}) {
  const [side, setSide] = useState(0)
  const team = side === 0 ? match.home : match.away
  const active = new Set(
    match.frame ? match.frame.fields[side].map((p) => p.id) : team.lineup.filter(Boolean),
  )
  const entered = new Set(
    match.events
      .filter((e) => e.type === 'substitution' && e.team_id === team.id)
      .map((e) => e.player_id),
  )
  const played = new Set([...team.lineup, ...entered])
  const groups = [
    { title: 'Em campo', players: team.players.filter((p) => active.has(p.id)), id: 'playing' },
    {
      title: 'Saíram de campo',
      players: team.players.filter((p) => played.has(p.id) && !active.has(p.id)),
      id: 'left',
    },
    {
      title: 'Banco de reservas',
      players: team.players.filter((p) => !played.has(p.id)),
      id: 'bench',
    },
  ]
  return (
    <section className="panel broadcast-lineups">
      <div className="section-heading">
        <div>
          <h2>Os nomes do jogo</h2>
          <p>Gols e cartões continuam registrados mesmo após a substituição.</p>
        </div>
        <Shield size={18} />
      </div>
      <div className="match-lineup-fields">
        {[match.home, match.away].map((team, index) => (
          <div key={team.id}>
            <h3>
              <Crest team={team} size={24} />
              {team.name} <small>{team.formation}</small>
            </h3>
            <Pitch
              team={team}
              slots={formations[team.formation]}
              field={match.frame?.fields[index]}
              awayKit={index === 1}
            />
          </div>
        ))}
      </div>
      <div className="team-switch">
        {[match.home, match.away].map((t, i) => (
          <button key={t.id} className={side === i ? 'active' : ''} onClick={() => setSide(i)}>
            <Crest team={t} size={23} />
            {t.name}
            <small>{t.formation}</small>
          </button>
        ))}
      </div>
      <div className="lineup-team-info">
        <span>
          <small>TÉCNICO</small>
          {team.coach || 'Não informado'}
        </span>
        <span>
          <small>ATAQUE</small>
          {team.attack_strategy || 'Equilibrado'}
        </span>
        <span>
          <small>DEFESA</small>
          {team.defense_strategy || 'Equilibrada'}
        </span>
      </div>
      <p className="help-text">
        {match.frame?.tactics?.[side]?.manual_control
          ? 'Trocas sob seu comando. Lesões ainda podem exigir substituições automáticas.'
          : 'Trocas automáticas consideram cansaço, placar, GER e encaixe tático. Reservas de GER menor também têm chance de entrar.'}
      </p>
      <div className="broadcast-roster">
        {groups
          .filter((g) => g.players.length)
          .map((group) => (
            <div key={group.id} className={`roster-group roster-group-${group.id}`}>
              <h3>
                {group.title}
                <span>{group.players.length}</span>
              </h3>
              {group.players.map((p) => {
                const rating = match.player_ratings.find(
                  (r) => r.team_id === team.id && r.id === p.id,
                )
                const info = playerEvents(match.events, team.id, p.id)
                return (
                  <div className="broadcast-player-row" key={p.id}>
                    <PlayerKit
                      kit={teamKit(team, side === 1)}
                      player={p}
                      color={team.color}
                      teamId={team.id}
                      markers={false}
                    />
                    <div className="broadcast-player-name">
                      <strong>
                        {p.name}
                        {p.captain && <span className="captain-label">C</span>}
                      </strong>
                      <small>
                        {p.position}
                        {info.entered
                          ? ` · Entrou ${matchMinute(info.entered.minute, info.entered.first_half_added)}`
                          : ''}
                        {info.left
                          ? ` · Saiu ${matchMinute(info.left.minute, info.left.first_half_added)}`
                          : ''}
                        {info.red ? ' · Expulso' : ''}
                        {info.injury ? ' · Lesionado' : ''}
                      </small>
                    </div>
                    <PlayerMarkers playerId={p.id} teamId={team.id} events={match.events} />
                    {rating && (
                      <b
                        className={`match-rating ${rating.rating >= 7.5 ? 'great' : rating.rating < 5.5 ? 'poor' : ''}`}
                      >
                        {rating.rating.toFixed(1)}
                      </b>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
      </div>
      {!!team.unavailable?.length && (
        <div className="unavailable">
          <HeartPulse size={16} />
          <div>
            <strong>Suspensos ou lesionados nesta partida</strong>
            <p>{team.unavailable.map((p) => p.name).join(', ')}</p>
          </div>
        </div>
      )}
    </section>
  )
}
