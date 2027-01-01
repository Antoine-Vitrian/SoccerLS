import { useCallback, useEffect, useRef, useState } from 'react'
import { Volume2, VolumeX } from 'lucide-react'
import { createPortal } from 'react-dom'
import { Crest } from './components'
import { matchMinute } from './MatchSymbols'
import type { Match, MatchEvent } from './types'
import './match-atmosphere.css'

const outcomes = new Set(['goal', 'penalty_miss', 'shootout_goal', 'shootout_miss'])
const moments = new Set([...outcomes, 'penalty', 'shootout_start'])
/** Goals also receive a three-second broadcast announcement. */
const simulationOnly = new Set([...outcomes, 'penalty'])
const scored = (event: MatchEvent) => ['goal', 'shootout_goal'].includes(event.type)
const eventKey = (event: MatchEvent, index: number) =>
  `${index}:${event.minute}:${event.type}:${event.team_id}:${event.player_id}`

export function useMatchAtmosphere(match: Match | null, motion = true) {
  const [enabled, setEnabled] = useState(() => localStorage.getItem('soccerls-crowd') !== 'off')
  const [blocked, setBlocked] = useState(false)
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const [moment, setMoment] = useState<{ event: MatchEvent; score: string; key: string } | null>(
    null,
  )
  const audio = useRef<HTMLAudioElement[]>([])
  const ambience = useRef<HTMLAudioElement | null>(null)
  const running = match?.status === 'live' && !match.paused
  const runningRef = useRef(running)
  runningRef.current = running
  const history = useRef<{ id: number; keys: Set<string> } | null>(null)
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const impact = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const stop = useCallback(() => {
    for (const clip of audio.current) {
      clip.pause()
      clip.currentTime = 0
    }
  }, [])

  const syncAmbience = useCallback(() => {
    const clip = ambience.current
    if (!clip) return
    if (!enabledRef.current || !runningRef.current || document.hidden) {
      clip.pause()
      return
    }
    void clip
      .play()
      .then(() => {
        if (!enabledRef.current || !runningRef.current || document.hidden) clip.pause()
        else setBlocked(false)
      })
      .catch(() => {
        if (enabledRef.current && runningRef.current && !document.hidden) setBlocked(true)
      })
  }, [])

  useEffect(() => {
    audio.current = ['/audio/crowd-goal.wav', '/audio/crowd-miss.wav'].map((url) => {
      const clip = new Audio(url)
      clip.preload = 'auto'
      clip.volume = 0.65
      return clip
    })
    const crowd = new Audio('/audio/crowd-ambience.wav')
    crowd.loop = true
    crowd.preload = 'auto'
    crowd.volume = 0.28
    ambience.current = crowd
    const onVisibility = () => {
      if (document.hidden) stop()
      syncAmbience()
    }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      stop()
      crowd.pause()
      ambience.current = null
      clearTimeout(expiry.current)
      clearTimeout(impact.current)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [stop, syncAmbience])

  useEffect(() => {
    syncAmbience()
  }, [match?.id, running, enabled, syncAmbience])

  // Called directly from a user gesture, before an asynchronous match command.
  const unlock = useCallback(() => {
    if (!enabledRef.current) return
    syncAmbience()
    for (const clip of audio.current) {
      clip.volume = 0
      void clip
        .play()
        .then(() => {
          clip.pause()
          clip.currentTime = 0
          clip.volume = 0.65
          setBlocked(false)
        })
        .catch(() => {
          clip.volume = 0.65
          setBlocked(true)
        })
    }
  }, [syncAmbience])

  const toggle = () => {
    if (blocked && enabled) {
      unlock()
      return
    }
    const next = !enabled
    enabledRef.current = next
    setEnabled(next)
    localStorage.setItem('soccerls-crowd', next ? 'on' : 'off')
    if (!next) {
      stop()
      ambience.current?.pause()
    } else unlock()
  }

  useEffect(() => {
    if (!match) return
    const entries = match.events.map((event, index) => ({ event, key: eventKey(event, index) }))
    if (history.current?.id !== match.id) {
      history.current = { id: match.id, keys: new Set(entries.map(({ key }) => key)) }
      clearTimeout(expiry.current)
      clearTimeout(impact.current)
      setMoment(null)
      stop()
      return
    }
    const fresh = entries.filter(({ key }) => !history.current!.keys.has(key))
    // Keep hidden penalty results pending until useBroadcastMatch reveals impact.
    for (const { key } of entries) history.current.keys.add(key)
    if (match.paused || document.hidden || match.status === 'scheduled') {
      clearTimeout(impact.current)
      stop()
      return
    }
    const latest = fresh
      .filter(({ event }) => moments.has(event.type) && event.minute >= match.minute - 1)
      .at(-1)
    if (!latest) return
    // A jump to the result should never play the whole match or show an old goal.
    if (match.status === 'finished' && latest.event.minute < match.duration - 1) return
    const event = latest.event
    const score = event.type.startsWith('shootout')
      ? `${match.frame?.shootout?.[0] ?? 0} – ${match.frame?.shootout?.[1] ?? 0}`
      : `${match.home_score} – ${match.away_score}`
    const present = () => {
      if (document.hidden) return
      if (scored(event) || !simulationOnly.has(event.type)) {
        setMoment({ event, score, key: latest.key })
        clearTimeout(expiry.current)
        expiry.current = setTimeout(() => setMoment(null), scored(event) ? 3000 : 2000)
      }
      if (enabledRef.current && outcomes.has(event.type)) {
        stop()
        const clip = audio.current[scored(event) ? 0 : 1]
        if (clip)
          void clip
            .play()
            .then(() => setBlocked(false))
            .catch(() => setBlocked(true))
      }
    }
    clearTimeout(impact.current)
    present()
  }, [match, enabled, motion, stop])

  return { enabled, blocked, toggle, unlock, moment }
}

export function CrowdControl({
  atmosphere,
}: {
  atmosphere: ReturnType<typeof useMatchAtmosphere>
}) {
  return (
    <button
      type="button"
      className="button button-secondary button-small crowd-control"
      onClick={atmosphere.toggle}
      aria-pressed={atmosphere.enabled}
      aria-label={
        atmosphere.blocked
          ? 'Ativar som da torcida'
          : atmosphere.enabled
            ? 'Silenciar torcida'
            : 'Ativar som da torcida'
      }
    >
      {atmosphere.enabled ? <Volume2 size={15} /> : <VolumeX size={15} />}
      {atmosphere.blocked
        ? 'Ativar som'
        : atmosphere.enabled
          ? 'Torcida ligada'
          : 'Torcida silenciada'}
    </button>
  )
}

export function MatchMoment({
  match,
  atmosphere,
}: {
  match: Match
  atmosphere: ReturnType<typeof useMatchAtmosphere>
}) {
  const [fullscreen, setFullscreen] = useState<Element | null>(null)
  useEffect(() => {
    const sync = () => {
      const element = document.fullscreenElement
      setFullscreen(element?.classList.contains('match-radar') ? element : null)
    }
    sync()
    document.addEventListener('fullscreenchange', sync)
    return () => document.removeEventListener('fullscreenchange', sync)
  }, [])
  if (!atmosphere.moment) return null
  const { event, score, key } = atmosphere.moment
  const goal = scored(event)
  const miss = ['penalty_miss', 'shootout_miss'].includes(event.type)
  const team =
    event.team_id === match.home.id
      ? match.home
      : event.team_id === match.away.id
        ? match.away
        : null
  const content = (
    <div
      key={key}
      className={`match-moment ${goal ? 'moment-goal' : miss ? 'moment-miss' : 'moment-penalty'}`}
      role="status"
      aria-live="polite"
    >
      <div className="moment-stripes" aria-hidden="true" />
      <span className="moment-kicker">
        {event.type.startsWith('shootout')
          ? 'DECISÃO POR PÊNALTIS'
          : matchMinute(event.minute, match.first_half_added)}
      </span>
      <strong className="moment-title">
        {goal
          ? 'GOOOL!'
          : miss
            ? 'PERDEU!'
            : event.type === 'shootout_start'
              ? 'HAJA CORAÇÃO'
              : 'É PÊNALTI!'}
      </strong>
      <div className="moment-player">
        {team && <Crest team={team} size={32} />}
        <div>
          <b>{event.player_name || (team ? team.name : 'Tudo se decide na marca da cal')}</b>
          <small>
            {team?.name}
            {goal && event.penalty ? ' · DE PÊNALTI' : ''}
            {goal && event.assist_name ? ` · Assistência de ${event.assist_name}` : ''}
          </small>
        </div>
      </div>
      {(goal || miss) && (
        <span className="moment-score">
          {match.home.short_name} <b>{score}</b> {match.away.short_name}
        </span>
      )}
    </div>
  )
  return fullscreen ? createPortal(content, fullscreen) : content
}
