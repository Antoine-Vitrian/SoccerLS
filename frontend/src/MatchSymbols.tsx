import { ArrowDownLeft, ArrowUpRight, HeartPulse } from 'lucide-react'
import { Shirt } from './TeamKits'
import type { Kit, MatchEvent, Player } from './types'

export function FootballIcon({ size = 16 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="10.5" fill="#f8fbff" stroke="#17284b" />
      <path
        d="m12 7 4.8 3.5-1.8 5.6H9l-1.8-5.6L12 7Zm-7.9-1L7 6.9l.2 3.6-4.5 2.1M19.9 6 17 6.9l-.2 3.6 4.5 2.1M6.2 20.5l.5-3.5L9 16.1M17.8 20.5l-.5-3.5-2.3-.9M12 1.5V7"
        fill="#17284b"
        stroke="#17284b"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function CardIcon({
  red = false,
  double = false,
  size = 16,
}: {
  red?: boolean
  double?: boolean
  size?: number
}) {
  return (
    <svg width={size} height={size + 2} viewBox="0 0 18 22" aria-hidden="true">
      {double && (
        <rect
          x="1"
          y="1"
          width="11"
          height="16"
          rx="2"
          fill="#ffcf3b"
          stroke="#10172b"
          strokeWidth="1.2"
        />
      )}
      <rect
        x={double ? 5 : 3}
        y={double ? 5 : 2}
        width="11"
        height="16"
        rx="2"
        fill={red ? '#ff526d' : '#ffd34d'}
        stroke={red ? '#ff9bab' : '#ffe593'}
        strokeWidth="1.2"
      />
    </svg>
  )
}

export function playerEvents(events: MatchEvent[], teamId: number, playerId: string) {
  const own = events.filter((e) => e.team_id === teamId && e.player_id === playerId)
  return {
    goals: own.filter((e) => e.type === 'goal'),
    yellow: own.filter((e) => e.type === 'yellow'),
    red: own.find((e) => e.type === 'red'),
    entered: own.find((e) => e.type === 'substitution'),
    left: events.find(
      (e) => e.team_id === teamId && e.type === 'substitution' && e.out_id === playerId,
    ),
    injury: own.find((e) => e.type === 'injury'),
  }
}
export function matchMinute(minute: number, firstHalfAdded = 0) {
  if (minute > 45 && minute <= 45 + firstHalfAdded) return `45+${minute - 45}′`
  const clock = minute > 45 + firstHalfAdded ? minute - firstHalfAdded : minute
  return clock > 90 ? `90+${clock - 90}′` : `${clock}′`
}

export function PlayerMarkers({
  events,
  teamId,
  playerId,
  layout = 'inline',
}: {
  events: MatchEvent[]
  teamId: number
  playerId: string
  layout?: 'inline' | 'stacked'
}) {
  const info = playerEvents(events, teamId, playerId)
  const showYellow =
    !!info.yellow.length &&
    !(info.red && (info.red.second_yellow || info.yellow.length >= 2))
  const goalCount = info.goals.length
  const goalMarker = !!goalCount && (
    <span
      className={`kit-marker marker-goal ${layout === 'stacked' ? 'marker-goal-lineup' : ''} ${goalCount > 1 ? 'is-multi' : ''}`}
      role="img"
      aria-label={`${goalCount} gol(s), ${info.goals.map((e) => matchMinute(e.minute, e.first_half_added)).join(', ')}`}
      title={`Gols: ${info.goals.map((e) => matchMinute(e.minute, e.first_half_added)).join(', ')}`}
    >
      <FootballIcon size={layout === 'stacked' ? (goalCount > 1 ? 11 : 13) : 15} />
      {goalCount > 1 && <b>{goalCount}</b>}
    </span>
  )
  const yellowMarker = showYellow && (
    <span
      className="kit-marker marker-yellow"
      role="img"
      aria-label={`${info.yellow.length} cartão(ões) amarelo(s)`}
      title={`Amarelo: ${info.yellow.map((e) => matchMinute(e.minute, e.first_half_added)).join(', ')}`}
    >
      <CardIcon double={info.yellow.length > 1} />
    </span>
  )
  const redMarker = info.red && (
    <span
      className="kit-marker marker-red"
      role="img"
      aria-label="Cartão vermelho"
      title={`Expulso aos ${matchMinute(info.red.minute, info.red.first_half_added)}`}
    >
      <CardIcon red />
    </span>
  )
  const inMarker = info.entered && (
    <span
      className="kit-marker marker-in"
      role="img"
      aria-label={`Entrou aos ${matchMinute(info.entered.minute, info.entered.first_half_added)}`}
      title={`Entrou aos ${matchMinute(info.entered.minute, info.entered.first_half_added)}`}
    >
      <ArrowUpRight size={layout === 'stacked' ? 13 : 14} />
    </span>
  )
  const outMarker = info.left && (
    <span
      className="kit-marker marker-out"
      role="img"
      aria-label={`Saiu aos ${matchMinute(info.left.minute, info.left.first_half_added)}`}
      title={`Saiu aos ${matchMinute(info.left.minute, info.left.first_half_added)}`}
    >
      <ArrowDownLeft size={layout === 'stacked' ? 13 : 14} />
    </span>
  )
  const injuryMarker = info.injury && (
    <span
      className="kit-marker marker-injury"
      role="img"
      aria-label="Saiu lesionado"
      title={`Lesão aos ${matchMinute(info.injury.minute, info.injury.first_half_added)}`}
    >
      <HeartPulse size={13} />
    </span>
  )
  if (layout === 'stacked') {
    const cards = [yellowMarker, redMarker].filter(Boolean)
    const subs = [inMarker, outMarker, injuryMarker].filter(Boolean)
    if (!cards.length && !subs.length && !goalMarker) return null
    return (
      <span className="player-markers player-markers-stacked player-markers-corner">
        {!!cards.length && <span className="marker-corner marker-corner-tr">{cards}</span>}
        {!!subs.length && <span className="marker-corner marker-corner-tl">{subs}</span>}
        {goalMarker && <span className="marker-corner marker-corner-br">{goalMarker}</span>}
      </span>
    )
  }
  return (
    <span className="player-markers">
      {goalMarker}
      {yellowMarker}
      {redMarker}
      {inMarker}
      {outMarker}
      {injuryMarker}
    </span>
  )
}

export function PlayerKit({
  player,
  color,
  teamId,
  events = [],
  markers = true,
  kit,
}: {
  kit?: Kit
  player: Player
  color: string
  teamId: number
  events?: MatchEvent[]
  markers?: boolean
}) {
  const primary = kit?.primary || color
  const rgb = primary
    .slice(1)
    .match(/.{2}/g)
    ?.map((v) => parseInt(v, 16)) || [180, 210, 240]
  const ink = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 135 ? '#0a1427' : '#ffffff'
  return (
    <span
      className="player-kit"
      style={{ '--kit-color': color, '--kit-ink': ink } as React.CSSProperties}
    >
      <span className="kit-jersey">
        <Shirt
          kit={kit || { design: 'plain', primary: color, secondary: '#ffffff', accent: ink }}
        />
        <b style={{ textShadow: `0 0 2px ${ink === '#ffffff' ? '#000000' : '#ffffff'}` }}>
          {player.number}
        </b>
        {player.captain && (
          <i className="kit-captain" title="Capitão">
            C
          </i>
        )}
      </span>
      {markers && <PlayerMarkers teamId={teamId} playerId={player.id} events={events} />}
    </span>
  )
}
