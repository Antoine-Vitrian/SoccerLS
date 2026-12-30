import { expect, test } from './fixtures'
import type { Match, TrackingFrame } from '../src/types'

test('defesa para escanteio e cartão mantêm cobrança, posse e nomes corretos', async ({
  page,
}, info) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const fields = [base.home, base.away].map((team, side) =>
    team.lineup.map((id, slot) => ({
      id: id!,
      slot,
      energy: 90,
      yellow: 0,
      x: slot === 0 ? (side ? 96.5 : 5) : 85 + (slot % 3) * 2,
      y: 12 + slot * 7,
    })),
  )
  const kicker = base.home.lineup[8]!
  const path = [
    { x: 96.5, y: 55 },
    { x: 100, y: 82 },
    { x: 98.7, y: 98.7 },
  ]
  const tracking: TrackingFrame['tracking'] = {
    phase: 'Defesa para escanteio',
    event_type: 'save',
    possession_team_id: base.home.id,
    carrier_id: kicker,
    attack_direction: 1,
    ball: path[2],
    path,
    restart: { kind: 'corner', team_id: base.home.id, taker_id: kicker },
    actions: [
      {
        kind: 'parry',
        label: 'Goleiro espalma pela linha de fundo',
        team_id: base.home.id,
        from_id: null,
        to_id: null,
        distance: 22,
      },
      {
        kind: 'corner_setup',
        label: 'Jogadores ocupam a área para o escanteio',
        team_id: base.home.id,
        from_id: null,
        to_id: kicker,
        to_team_id: base.home.id,
        distance: 15,
      },
    ],
  }
  tracking.player_paths = Object.fromEntries(
    fields.flat().map((p) => [p.id, path.map(() => ({ x: p.x, y: p.y }))]),
  )
  const game: Match = {
    ...base,
    id: 8989,
    minute: 1,
    status: 'live',
    paused: 1,
    home_score: 0,
    away_score: 0,
    events: [],
    tracking_frames: [{ minute: 1, fields, tracking }],
    frame: {
      minute: 1,
      fields,
      tracking,
      score: [0, 0],
      stats: [{ possession: 50 }, { possession: 50 }],
    },
  }
  await page.route('**/api/matches/8989', (route) => route.fulfill({ json: game }))
  await page.goto('/#match/8989')
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  const radar = page.locator('.match-radar')
  await expect(radar.locator('canvas')).toHaveCount(2)
  await expect(radar).toHaveAttribute('data-restart', 'corner')
  await expect(radar).toHaveAttribute('data-possession-team', String(base.home.id))
  await expect(radar).toHaveAttribute('data-carrier', kicker)
  await expect(radar.locator('.radar-action')).toContainText('Jogadores ocupam a área')
  await radar.scrollIntoViewIfNeeded()
  await page.screenshot({ path: info.outputPath('keeper-corner.png'), fullPage: true })
  const offender = base.home.lineup[4]!,
    taker = base.away.lineup[5]!
  const foul: TrackingFrame['tracking'] = {
    ...tracking,
    phase: 'Cartão amarelo · falta para o adversário',
    event_type: 'yellow',
    possession_team_id: base.away.id,
    carrier_id: taker,
    ball: { x: 50, y: 50 },
    path: [tracking.ball, { x: 50, y: 50 }],
    player_paths: undefined,
    restart: { kind: 'free_kick', team_id: base.away.id, taker_id: taker },
    actions: [
      {
        kind: 'foul',
        label: 'Falta · posse para quem vai cobrar',
        team_id: base.home.id,
        to_team_id: base.away.id,
        from_id: offender,
        to_id: taker,
        distance: 42,
      },
    ],
  }
  game.minute = 2
  game.frame = { ...game.frame!, minute: 2, tracking: foul }
  game.tracking_frames!.push({ minute: 2, fields, tracking: foul })
  await page.reload()
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await expect(radar).toHaveAttribute('data-restart', 'free_kick')
  await expect(radar).toHaveAttribute('data-possession-team', String(base.away.id))
  await expect(radar).toHaveAttribute('data-carrier', taker)
  await expect(radar.locator('.radar-action')).toContainText('Falta · posse para quem vai cobrar')
  await expect(radar.locator('.radar-action .radar-play-name').last()).toHaveAttribute(
    'title',
    base.away.players.find((p) => p.id === taker)!.name,
  )
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await page.screenshot({ path: info.outputPath('foul-restart-mobile.png'), fullPage: true })
  expect(errors).toEqual([])
})

test('campo 2D anima a partida, congela ao pausar e funciona no celular', async ({ page }) => {
  test.setTimeout(60000)
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const league = await (
    await page.request.post('/api/leagues', {
      data: { name: `Radar ${Date.now()}`, team_ids: [1, 2], double_round: false },
    })
  ).json()
  const matchId = league.next_match_id
  expect(matchId).toBeTruthy()
  await page.addInitScript((id) => localStorage.setItem('soccerls-league', String(id)), league.id)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto(`/#match/${matchId}`)
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  const radar = page.locator('.match-radar')
  await expect(radar).toHaveAttribute('data-player-count', '22')
  await expect(radar.locator('canvas')).toHaveCount(2)
  await expect(page.getByText('O palco está pronto.', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await expect(radar).toHaveAttribute('data-state', 'playing')
  await expect
    .poll(async () => Number(await radar.getAttribute('data-minute')), { timeout: 25000 })
    .toBeGreaterThan(1)
  const canvas = radar.locator('canvas').last()
  const snapshot1 = await canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL())
  await expect
    .poll(() => canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL()))
    .not.toBe(snapshot1)
  await page.getByRole('button', { name: 'Pausar', exact: true }).click()
  await expect(radar).toHaveAttribute('data-state', 'pausado')
  const frozen = await canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL())
  const ball = [await radar.getAttribute('data-ball-x'), await radar.getAttribute('data-ball-y')]
  // Poll through a server refresh while paused; both canvas and ball remain unchanged.
  await page.waitForResponse((response) => response.url().endsWith(`/api/matches/${matchId}`))
  expect(await canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL())).toBe(frozen)
  expect([
    await radar.getAttribute('data-ball-x'),
    await radar.getAttribute('data-ball-y'),
  ]).toEqual(ball)
  await page.getByRole('button', { name: 'Nomes', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Nomes', exact: true })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await page.getByRole('button', { name: 'Trajetória', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Trajetória', exact: true })).toHaveAttribute(
    'aria-pressed',
    'false',
  )
  const select = page.getByLabel('Destacar jogador no campo')
  const firstPlayer = await select.locator('optgroup option').first().getAttribute('value')
  await select.selectOption(firstPlayer!)
  await expect(page.locator('.selected-player-detail')).toBeVisible()
  await page.getByRole('button', { name: 'Formação', exact: true }).click()
  await expect(page.locator('.arena-player')).toHaveCount(22)
  await page.getByRole('button', { name: 'Jogo 2D', exact: true }).click()
  await expect(radar).toHaveAttribute('data-state', 'pausado')
  await page.setViewportSize({ width: 390, height: 844 })
  await radar.scrollIntoViewIfNeeded()
  const bounds = (await radar.locator('canvas').first().boundingBox())!
  expect(bounds.height).toBeGreaterThan(bounds.width)
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({ path: test.info().outputPath('radar-mobile.png'), fullPage: true })
  await page.setViewportSize({ width: 1440, height: 1080 })
  await page.screenshot({ path: test.info().outputPath('radar-desktop.png'), fullPage: true })
  await page.reload()
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await expect(radar).toHaveAttribute('data-state', 'pausado')
  expect([
    await radar.getAttribute('data-ball-x'),
    await radar.getAttribute('data-ball-y'),
  ]).toEqual(ball)
  await page.getByRole('button', { name: 'Continuar', exact: true }).click()
  await expect(page.getByLabel('Velocidade da simulação')).toHaveCount(0)
  await expect(radar.locator('.radar-speed')).toHaveText('Ritmo padrão')
  await page.getByRole('button', { name: 'Ir ao resultado', exact: true }).click()
  await expect(radar).toHaveAttribute('data-state', 'encerrado')
  expect(errors).toEqual([])
})

test('acompanha cada passe na sequência correta e guarda o histórico', async ({ page }) => {
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const fields = [base.home, base.away].map((team, side) =>
    team.lineup.map((id, slot) => ({
      id: id!,
      slot,
      energy: 85,
      yellow: 0,
      x: (side ? 65 : 10) + slot * 2,
      y: 10 + slot * 7,
    })),
  )
  const [a, b, c] = fields[0].slice(3, 6).map((p) => p.id)
  const tracking: TrackingFrame['tracking'] = {
    phase: 'Construção da jogada',
    possession_team_id: base.home.id,
    carrier_id: a,
    event_type: 'passing',
    attack_direction: 1,
    ball: { x: 16, y: 31 },
    path: [{ x: 16, y: 31 }],
    actions: [],
  }
  const frames: TrackingFrame[] = [{ minute: 4, tracking, fields }]
  const game: Match = {
    ...base,
    id: 7878,
    minute: 4,
    status: 'live',
    paused: 0,
    step_seconds: 2,
    frame_progress: 0,
    tracking_frames: frames,
    frame: { ...frames[0], stats: [{ possession: 55 }, { possession: 45 }], score: [0, 0] },
  }
  await page.route('**/api/matches/7878', (route) => route.fulfill({ json: game }))
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  await page.goto('/#match/7878')
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  const radar = page.locator('.match-radar')
  await expect(radar.locator('canvas')).toHaveCount(2)
  await radar.scrollIntoViewIfNeeded()
  const path = [tracking.ball, { x: 18, y: 38 }, { x: 20, y: 45 }]
  const next: TrackingFrame = {
    minute: 5,
    fields,
    tracking: {
      ...tracking,
      carrier_id: c,
      path,
      ball: path[2],
      actions: [
        {
          kind: 'pass',
          team_id: base.home.id,
          label: 'Passe curto',
          from_id: a,
          to_id: b,
          distance: 5,
        },
        {
          kind: 'pass',
          team_id: base.home.id,
          label: 'Passe curto',
          from_id: b,
          to_id: c,
          distance: 5,
        },
      ],
    },
  }
  frames.push(next)
  game.minute = 5
  Object.assign(game.frame!, next)
  const sequence = radar.locator('.radar-sequence li[data-kind="pass"]')
  const names = radar.locator('.radar-action .radar-play-name')
  const name = (id: string) => base.home.players.find((p) => p.id === id)!.name
  const activePair = () =>
    names.evaluateAll((players) => players.map((p) => p.getAttribute('title')))
  await expect.poll(activePair).toEqual([name(a), name(b)])
  await expect(sequence).toHaveCount(2)
  await expect.poll(activePair).toEqual([name(b), name(c)])
  await expect(radar.locator('.radar-action')).toContainText('5 m')
})
