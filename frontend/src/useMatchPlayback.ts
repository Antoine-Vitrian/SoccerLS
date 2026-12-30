import { useEffect, useRef, useState } from 'react'
import type { Match } from './types'
import { MatchPlayback } from './matchPlayback'

export default function useMatchPlayback(game: Match | null, immediate: boolean) {
  const playback = useRef(new MatchPlayback())
  const [view, setView] = useState<Match | null>(null)
  useEffect(() => {
    if (!game) {
      setView(null)
      return
    }
    playback.current.ingest(game, immediate)
    setView(playback.current.view())
  }, [game, immediate])
  useEffect(() => {
    if (!game || immediate || game.status === 'scheduled' || game.paused) return
    let last = performance.now()
    let frame = 0
    const loop = (now: number) => {
      if (!document.hidden) {
        playback.current.advance((now - last) / 1000)
        const next = playback.current.view()
        setView(next)
        if (next?.status === 'finished') return
      }
      last = now
      frame = window.requestAnimationFrame(loop)
    }
    frame = window.requestAnimationFrame(loop)
    return () => window.cancelAnimationFrame(frame)
  }, [game?.id, game?.status, game?.paused, immediate])
  return view?.id === game?.id ? view : game
}
