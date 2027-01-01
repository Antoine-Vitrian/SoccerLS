import { test, expect } from './fixtures'
import type { Match, MatchEvent } from '../src/types'

test('curated feed, first-half added time, crowd reactions and saved mute preference', async ({
  page,
}, info) => {
  for (const name of ['crowd-goal', 'crowd-miss', 'crowd-ambience']) {
    const response = await page.request.get(`/audio/${name}.wav`)
    expect(response.headers()['content-type']).toContain('audio/wav')
    expect((await response.body()).subarray(0, 4).toString()).toBe('RIFF')
  }
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const scorer = base.home.players[9]
  const event = (type: string, minute: number, extra: Partial<MatchEvent> = {}): MatchEvent => ({
    type,
    minute,
    team_id: base.home.id,
    player_id: scorer.id,
    player_name: scorer.name,
    text: type,
    ...extra,
  })
  const oldEvents = [
    event('kickoff', 0),
    event('goal', 12),
    event('foul', 19),
    event('offside', 21),
    event('corner', 25),
    event('shot', 28),
    event('injury', 29),
    event('yellow', 32),
    event('substitution', 40, { out_name: base.home.players[8].name }),
    event('added_time', 45, { period: 1, added_minutes: 3 }),
  ]
  const fixture: Match = {
    ...base,
    id: 9200,
    status: 'live',
    paused: 0,
    minute: 46,
    first_half_added: 3,
    home_score: 1,
    away_score: 0,
    duration: 98,
    regular_duration: 98,
    speed: 1,
    step_seconds: 1,
    frame_progress: 0,
    events: oldEvents,
    frame: {
      minute: 46,
      score: [1, 0],
      stats: [{ possession: 50 }, { possession: 50 }],
      fields: [base.home, base.away].map((team) =>
        team.lineup.map((id, slot) => ({
          id: id!,
          slot,
          energy: 80,
          yellow: 0,
        })),
      ),
    },
  }
  await page.addInitScript(() => {
    if (localStorage.getItem('soccerls-crowd') === null)
      localStorage.setItem('soccerls-crowd', 'on')
    const heard: string[] = []
    const playing = new Set<HTMLMediaElement>()
    Object.assign(window, { heard, playing })
    HTMLMediaElement.prototype.play = function () {
      if (this.volume > 0) {
        heard.push(this.src.split('/').at(-1)!)
        playing.add(this)
      }
      return Promise.resolve()
    }
    HTMLMediaElement.prototype.pause = function () {
      playing.delete(this)
    }
  })
  await page.route('**/api/matches/9200', (route) => route.fulfill({ json: fixture }))
  await page.route('**/api/live-matches', (route) => route.fulfill({ json: [] }))
  await page.goto('/#match/9200')
  await expect(page.locator('.match-clock')).toContainText('45+1′')
  await expect(page.locator('.added-time-chip')).toHaveText('+3 MIN')
  for (const type of ['foul', 'offside', 'corner', 'shot', 'injury']) {
    await expect(page.locator(`.timeline .event-${type}`)).toHaveCount(0)
  }
  await expect(page.locator('.timeline .event-kickoff')).toHaveCount(1)
  await expect(page.locator('.timeline .event-substitution')).toHaveCount(1)
  await expect(page.locator('.timeline .event-yellow')).toHaveCount(1)
  await expect(page.locator('.match-moment')).toHaveCount(0)
  const heard = () =>
    page.evaluate(() =>
      (window as unknown as { heard: string[] }).heard.filter(
        (name) => name !== 'crowd-ambience.wav',
      ),
    )
  const ambientPlaying = () =>
    page.evaluate(() =>
      [...(window as unknown as { playing: Set<HTMLMediaElement> }).playing].some(
        (clip) => clip.loop && clip.src.endsWith('/crowd-ambience.wav'),
      ),
    )
  await expect.poll(ambientPlaying).toBe(true)
  expect(await heard()).toEqual([])

  fixture.minute = 47
  fixture.home_score = 2
  fixture.events = [
    ...fixture.events,
    event('goal', 47, { assist_name: base.home.players[5].name }),
  ]
  await expect.poll(heard).toEqual(['crowd-goal.wav'])
  expect(await ambientPlaying()).toBe(true)
  await expect(page.locator('.match-moment')).toContainText('GOOOL!')
  await expect(page.locator('.match-moment')).toContainText(scorer.name)
  await page.waitForTimeout(2000)
  await expect(page.locator('.match-moment')).toBeVisible()
  await expect(page.locator('.match-moment')).toHaveCount(0, { timeout: 1800 })
  await page.screenshot({ path: info.outputPath('goal-desktop.png'), fullPage: true })
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await page.screenshot({ path: info.outputPath('goal-mobile.png'), fullPage: true })

  fixture.minute = 48
  fixture.events = [...fixture.events, event('penalty_miss', 48)]
  await expect(page.locator('.match-moment')).toHaveCount(0)
  await expect.poll(heard).toEqual(['crowd-goal.wav', 'crowd-miss.wav'])
  await page.getByRole('button', { name: 'Silenciar torcida', exact: true }).click()
  await expect.poll(ambientPlaying).toBe(false)
  fixture.minute = 49
  fixture.events = [...fixture.events, event('kickoff', 49)]
  await expect(page.locator('.match-clock')).toContainText('46′')
  await expect(page.locator('.added-time-chip')).toHaveCount(0)
  fixture.minute = 50
  fixture.home_score = 3
  fixture.events = [...fixture.events, event('goal', 50)]
  await expect(page.locator('.match-moment')).toContainText('GOOOL!')
  expect(await heard()).toEqual(['crowd-goal.wav', 'crowd-miss.wav'])
  expect(await page.evaluate(() => localStorage.getItem('soccerls-crowd'))).toBe('off')
  await page.reload()
  await expect(
    page.getByRole('button', { name: 'Ativar som da torcida', exact: true }),
  ).toBeVisible()
  await expect(page.locator('.match-moment')).toHaveCount(0)
  expect(await heard()).toEqual([])
  expect(await ambientPlaying()).toBe(false)
  await page.getByRole('button', { name: 'Ativar som da torcida', exact: true }).click()
  await expect.poll(ambientPlaying).toBe(true)
  fixture.paused = 1
  await expect.poll(ambientPlaying).toBe(false)
  fixture.paused = 0
  await expect.poll(ambientPlaying).toBe(true)
  fixture.status = 'finished'
  await expect.poll(ambientPlaying).toBe(false)
})
