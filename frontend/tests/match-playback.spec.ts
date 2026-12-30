import { expect, test } from '@playwright/test'
import { MatchPlayback } from '../src/matchPlayback'
import type { Match, TrackingFrame } from '../src/types'

function scene(minute: number, seconds: number, score = [0, 0]): TrackingFrame {
  return {
    minute,
    score,
    step_seconds: seconds,
    fields: [[], []],
    stats: [{ shots: minute }, {}],
    tracking: {
      ball: { x: minute * 10, y: 50 },
      path: [{ x: 0, y: 50 }],
      possession_team_id: 1,
      carrier_id: null,
      phase: 'Passe',
      event_type: 'passing',
      attack_direction: 1,
    },
  }
}
function game(frames: TrackingFrame[], status: 'live' | 'finished' = 'live'): Match {
  const current = frames.at(-1)!
  return {
    id: 7,
    status,
    minute: current.minute,
    duration: 3,
    paused: 0,
    home: { id: 1 },
    away: { id: 2 },
    events: [{ minute: 2, type: 'goal', team_id: 1 }],
    home_score: current.score![0],
    away_score: current.score![1],
    player_ratings: [],
    frame: current,
    tracking_frames: frames,
    step_seconds: current.step_seconds,
  } as unknown as Match
}
const advance = (playback: MatchPlayback, seconds: number) => {
  for (let tick = 0; tick < Math.ceil(seconds * 20); tick++) playback.advance(0.05)
}

test('a server update cannot interrupt the current pass or skip queued scenes', () => {
  const playback = new MatchPlayback()
  const frames = [scene(0, 3), scene(1, 4), scene(2, 2, [1, 0]), scene(3, 1.8, [1, 0])]
  playback.ingest(game(frames.slice(0, 1)))
  advance(playback, 1)
  const progress = playback.view()!.frame_progress
  playback.ingest(game(frames))
  expect(playback.view()!.minute).toBe(0)
  expect(playback.view()!.frame_progress).toBe(progress)
  expect(playback.view()!.home_score).toBe(0)
  expect(playback.view()!.events).toEqual([])
  advance(playback, 2.05)
  expect(playback.view()!.minute).toBe(1)
  expect(playback.view()!.home_score).toBe(0)
  advance(playback, 3.8)
  expect(playback.view()!.minute).toBe(1)
  advance(playback, 0.3)
  expect(playback.view()!.minute).toBe(2)
  expect(playback.view()!.home_score).toBe(1)
})

test('a completed server match plays its remaining scenes before showing the result', () => {
  const playback = new MatchPlayback()
  const frames = [scene(0, 2), scene(1, 2), scene(2, 2), scene(3, 1.8)]
  playback.ingest(game(frames.slice(0, 1)))
  playback.ingest(game(frames, 'finished'))
  expect(playback.view()!.status).toBe('live')
  advance(playback, 6.2)
  expect(playback.view()!.status).toBe('live')
  advance(playback, 2)
  expect(playback.view()!.status).toBe('finished')
})

test('pausing and delayed browser ticks never advance past unseen actions', () => {
  const playback = new MatchPlayback()
  const raw = game([scene(0, 3), scene(1, 3)])
  playback.ingest({
    ...raw,
    minute: 0,
    frame: raw.tracking_frames![0] as NonNullable<Match['frame']>,
  })
  playback.advance(200)
  expect(playback.view()!.minute).toBe(0)
  const progress = playback.view()!.frame_progress
  playback.ingest({ ...raw, paused: 1 })
  advance(playback, 30)
  expect(playback.view()!.minute).toBe(0)
  expect(playback.view()!.frame_progress).toBe(progress)
  playback.ingest(raw, true)
  expect(playback.view()!.minute).toBe(1)
})
