import { expect, test } from './fixtures'
import type { Match, TrackingFrame } from '../src/types'

test('the scoreboard reveals an open-play goal only when the shot arrives', async ({ page }) => {
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const shooter = base.home.players.find((player) => player.id === base.home.lineup[9])!
  const tracking = {
    event_type: 'goal',
    phase: 'Gol!',
    attack_direction: 1,
    possession_team_id: base.away.id,
    carrier_id: null,
    ball: { x: 50, y: 50 },
    path: [
      { x: 88, y: 50 },
      { x: 100, y: 49 },
      { x: 50, y: 50 },
    ],
    actions: [
      {
        kind: 'goal' as const,
        label: 'Gol!',
        team_id: base.home.id,
        from_id: shooter.id,
        to_id: null,
        distance: 13,
        duration: 1,
      },
      {
        kind: 'center_reset' as const,
        label: 'Bola volta ao meio',
        team_id: base.away.id,
        from_id: null,
        to_id: null,
        distance: 52,
        duration: 2,
      },
    ],
  }
  const fields = [base.home, base.away].map((team, side) =>
    team.lineup.map((id, slot) => ({
      id: id!,
      slot,
      energy: 90,
      yellow: 0,
      x: side ? 70 : 40,
      y: 8 + slot * 8,
    })),
  )
  const frame = {
    minute: 12,
    score: [1, 0],
    fields,
    stats: [{ possession: 50 }, { possession: 50 }],
    tracking,
  }
  const game: Match = {
    ...base,
    id: 9898,
    status: 'live',
    paused: 0,
    minute: 12,
    home_score: 1,
    away_score: 0,
    step_seconds: 9,
    frame_progress: 0,
    frame,
    tracking_frames: [frame],
    events: [
      {
        type: 'goal',
        minute: 12,
        team_id: base.home.id,
        player_id: shooter.id,
        player_name: shooter.name,
        text: 'Gol!',
      },
    ],
  }
  await page.route('**/api/matches/9898', (route) => route.fulfill({ json: game }))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#match/9898')
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await expect(page.locator('.big-score')).toHaveText('0:0')
  await expect(page.locator('.event-goal')).toHaveCount(0)
  await expect(page.locator('.big-score')).toHaveText('1:0', { timeout: 6000 })
  await expect(page.locator('.event-goal')).toHaveCount(1)
  await expect(page.locator('.radar-action')).toHaveAttribute('data-action', 'center_reset')
  const plays = page.getByRole('list', { name: 'Sequência de jogadas' }).locator('li')
  await expect(plays).toHaveCount(1)
  await expect(plays.first()).toHaveAttribute('data-kind', 'goal')
})

test('late updates keep every complete scene before showing the final score', async ({ page }) => {
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const fields = [base.home, base.away].map((team, side) =>
    team.lineup.map((id, slot) => ({
      id: id!,
      slot,
      energy: 90,
      yellow: 0,
      x: side ? 70 : 30,
      y: 8 + slot * 8,
    })),
  )
  const frames: TrackingFrame[] = [0, 1, 2, 3].map((minute) => ({
    minute,
    fields,
    score: [minute >= 2 ? 1 : 0, 0],
    stats: [{ possession: 50 }, { possession: 50 }],
    step_seconds: 2.4,
    tracking: {
      ball: { x: 30 + minute * 6, y: 50 },
      path: [
        { x: 24 + minute * 6, y: 50 },
        { x: 30 + minute * 6, y: 50 },
      ],
      possession_team_id: base.home.id,
      carrier_id: base.home.lineup[5],
      phase: `Jogada ${minute}`,
      event_type: 'passing',
      attack_direction: 1,
      actions: [
        {
          kind: 'pass',
          label: `Passe ${minute}`,
          from_id: base.home.lineup[4],
          to_id: base.home.lineup[5],
          team_id: base.home.id,
          distance: 6,
          duration: 2.4,
        },
      ],
    },
  }))
  const initial: Match = {
    ...base,
    id: 9899,
    minute: 0,
    status: 'live',
    paused: 0,
    duration: 3,
    step_seconds: 2.4,
    frame_progress: 0,
    home_score: 0,
    away_score: 0,
    events: [],
    frame: frames[0] as NonNullable<Match['frame']>,
    tracking_frames: [frames[0]],
  }
  let latest = initial
  await page.route('**/api/matches/9899', (route) => route.fulfill({ json: latest }))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#match/9899')
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  const radar = page.locator('.match-radar')
  await expect(radar).toHaveAttribute('data-minute', '0')
  latest = {
    ...initial,
    status: 'finished',
    minute: 3,
    home_score: 1,
    frame: frames[3] as NonNullable<Match['frame']>,
    tracking_frames: frames,
  }
  await page.waitForResponse((response) => response.url().endsWith('/api/matches/9899'))
  await expect(radar).toHaveAttribute('data-minute', '0')
  await expect(page.locator('.big-score')).toHaveText('0:0')
  await expect(radar).toHaveAttribute('data-minute', '1', { timeout: 6000 })
  await expect(radar).toHaveAttribute('data-minute', '2', { timeout: 6000 })
  await expect(radar).toHaveAttribute('data-minute', '3', { timeout: 6000 })
  await expect(radar).toHaveAttribute('data-state', 'encerrado', { timeout: 6000 })
})
