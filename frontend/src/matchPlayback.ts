import type { Match, TrackingFrame } from './types'

/** A network refresh adds scenes; it never replaces a scene already being shown. */
export class MatchPlayback {
  private frames = new Map<number, TrackingFrame>()
  private game: Match | null = null
  private minute = 0
  private elapsed = 0
  private immediate = false
  private lastReceived = -1

  ingest(game: Match, immediate = false) {
    const reset = this.game?.id !== game.id || this.game.status === 'scheduled'
    const pausedPositionChanged =
      game.paused &&
      this.game?.paused &&
      game.minute === this.minute &&
      game.frame_progress !== this.game.frame_progress
    if (reset) {
      this.frames.clear()
      this.minute = game.minute
      this.elapsed = 0
      this.immediate = game.status === 'finished'
      this.lastReceived = -1
    }
    this.immediate ||= immediate
    for (const frame of game.tracking_frames ?? []) this.frames.set(frame.minute, frame)
    if (game.frame?.tracking)
      this.frames.set(game.minute, {
        ...game.frame,
        tracking: game.frame.tracking,
        step_seconds: game.step_seconds,
      })
    this.lastReceived = Math.max(this.lastReceived, game.minute)
    if ((reset && game.paused) || pausedPositionChanged)
      this.elapsed = (game.frame_progress ?? 0) * (game.step_seconds ?? 1.8)
    this.game = game
  }

  get receivedMinute() {
    return this.lastReceived
  }

  advance(seconds: number) {
    const game = this.game
    if (!game || game.status === 'scheduled' || game.paused || this.immediate) return
    let budget = Math.max(0, Math.min(seconds, 0.2))
    while (budget > 0) {
      const frame = this.frames.get(this.minute)
      if (!frame) return
      const duration = frame.step_seconds ?? frame.playback_seconds ?? game.step_seconds ?? 1.8
      const remaining = duration - this.elapsed
      if (budget < remaining) {
        this.elapsed += budget
        return
      }
      budget -= remaining
      this.elapsed = duration
      if (!this.frames.has(this.minute + 1)) return
      this.minute += 1
      this.elapsed = 0
      for (const minute of this.frames.keys())
        if (minute < this.minute - 10) this.frames.delete(minute)
    }
  }

  view(): Match | null {
    const game = this.game
    if (!game || game.status === 'scheduled' || this.immediate) return game
    const scene = this.frames.get(this.minute)
    if (!scene || !game.frame) return game
    const duration = scene.step_seconds ?? scene.playback_seconds ?? game.step_seconds ?? 1.8
    const score = scene.score ?? game.frame.score
    const finished =
      game.status === 'finished' && this.minute >= game.duration && this.elapsed >= duration
    return {
      ...game,
      status: finished ? 'finished' : 'live',
      minute: this.minute,
      home_score: score[0],
      away_score: score[1],
      step_seconds: duration,
      frame_progress: Math.min(1, this.elapsed / duration),
      events: game.events.filter((event) => event.minute <= this.minute),
      player_ratings: this.minute === game.minute ? game.player_ratings : [],
      aggregate: game.aggregate?.map(
        (goals, side) => goals - game.frame!.score[side] + score[side],
      ),
      home: { ...game.home, ...scene.tactics?.[0] },
      away: { ...game.away, ...scene.tactics?.[1] },
      frame: { ...game.frame, ...scene, score, stats: scene.stats ?? game.frame.stats },
      tracking_frames: [...this.frames.values()]
        .filter((frame) => frame.minute <= this.minute)
        .sort((a, b) => a.minute - b.minute),
      shootout_home: finished ? game.shootout_home : null,
      shootout_away: finished ? game.shootout_away : null,
      winner_id: finished ? game.winner_id : null,
    }
  }
}
