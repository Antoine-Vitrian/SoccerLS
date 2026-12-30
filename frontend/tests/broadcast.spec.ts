import { expect, test } from './fixtures'
import type { League, Match, MatchEvent, PlayerStats } from '../src/types'

test('match shirts identify goals, yellow cards, dismissals and substitutions, including players who left', async ({
  page,
}, testInfo) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const { home, away } = base
  const scorer = home.players[9],
    outgoing = home.players[8],
    incoming = home.players[19],
    yellow = home.players[2],
    red = away.players[2],
    awayScorer = away.players[9]
  const event = (
    type: string,
    minute: number,
    team_id: number | null,
    player: typeof scorer | null,
    text: string,
    extra: Partial<MatchEvent> = {},
  ): MatchEvent => ({
    type,
    minute,
    team_id,
    player_id: player?.id || null,
    player_name: player?.name || null,
    text,
    ...extra,
  })
  const events = [
    event('kickoff', 0, null, null, 'Bola rolando!'),
    event('goal', 12, home.id, scorer, `${scorer.name} faz o gol!`, {
      assist_name: home.players[5].name,
    }),
    event('yellow', 15, home.id, yellow, 'Cartão amarelo.'),
    event('goal', 20, away.id, awayScorer, 'Gol do visitante!'),
    event('yellow', 25, away.id, red, 'Cartão amarelo.'),
    event('goal', 31, home.id, scorer, 'Mais um gol!'),
    event('goal', 50, home.id, outgoing, 'Gol antes de sair.'),
    event('substitution', 65, home.id, incoming, 'Substituição.', {
      out_id: outgoing.id,
      out_name: outgoing.name,
      reason: 'Renovar o fôlego e proteger a vantagem',
      out_energy: 61,
    }),
    event('yellow', 72, away.id, red, 'Segundo amarelo.'),
    event('red', 72, away.id, red, 'Expulso pelo segundo amarelo.', { second_yellow: true }),
  ]
  const homeField = home.lineup.map((id, slot) => ({
    id: id === outgoing.id ? incoming.id : id!,
    slot,
    energy: 78,
    yellow: id === yellow.id ? 1 : 0,
  }))
  const awayField = away.lineup.flatMap((id, slot) =>
    id === red.id ? [] : [{ id: id!, slot, energy: 74, yellow: 0 }],
  )
  const stats = {
    shots: 12,
    on_target: 7,
    xg: 2.3,
    possession: 54,
    corners: 4,
    fouls: 8,
    saves: 3,
    yellow: 1,
    red: 0,
    substitutions: 1,
  }
  const fixture: Match = {
    ...base,
    id: 4242,
    status: 'live',
    paused: 1,
    minute: 73,
    home_score: 3,
    away_score: 1,
    events,
    winner_id: null,
    shootout_home: null,
    shootout_away: null,
    frame: {
      minute: 73,
      score: [3, 1],
      fields: [homeField, awayField],
      stats: [
        stats,
        {
          ...stats,
          shots: 9,
          on_target: 4,
          xg: 0.9,
          possession: 46,
          yellow: 2,
          red: 1,
          substitutions: 0,
        },
      ],
    },
    player_ratings: [
      {
        id: scorer.id,
        team_id: home.id,
        name: scorer.name,
        position: scorer.position,
        minutes: 73,
        rating: 8.7,
        goals: 2,
        assists: 0,
        saves: 0,
        tackles: 0,
      },
    ],
  }
  await page.route('**/api/matches/4242', (route) => route.fulfill({ json: fixture }))
  await page.route('**/api/live-matches', (route) =>
    route.fulfill({ json: [{ ...fixture, shootout: null }] }),
  )
  await page.goto('/#match/4242')
  await expect(page.locator('.substitution-reason')).toContainText('proteger a vantagem')
  await expect(page.locator('.substitution-reason')).toContainText('61% de energia')
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await page.getByRole('button', { name: 'Formação', exact: true }).click()
  await expect(page.locator('.arena-player')).toHaveCount(21)
  await expect(page.locator('.floating-score')).toHaveCount(0)
  // Leave enough scroll space to move the entire scoreboard out of view.
  await page.setViewportSize({ width: 1440, height: 800 })
  await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight))
  await expect(page.locator('.floating-score')).toBeVisible()
  await expect(page.locator('.floating-score-clock')).toContainText('73')
  await expect(page.locator('.floating-score-result')).toHaveText('3:1')
  await expect(page.locator('.floating-score .crest, .floating-score .crest-image')).toHaveCount(2)
  await page.evaluate(() => window.scrollTo(0, 0))
  await expect(page.locator('.floating-score')).toHaveCount(0)
  await page.setViewportSize({ width: 1440, height: 1080 })
  const scorerKit = page.getByRole('button', {
    name: `${scorer.name}, camisa ${scorer.number}, ${home.short_name}`,
    exact: true,
  })
  await expect(scorerKit.locator('.marker-goal b')).toHaveText('2')
  await expect(page.locator('.team-scorers').first()).toContainText(scorer.name)
  await expect(page.locator('.team-scorers').first()).toContainText(outgoing.name)
  await expect(page.locator('.team-scorers').nth(1).locator('.team-scorer-red')).toContainText(
    red.name,
  )
  await expect(page.locator('.arena-player .marker-yellow')).toHaveCount(1)
  await expect(page.locator('.arena-player .marker-in')).toHaveCount(1)
  await page.getByRole('tab', { name: 'Visão geral', exact: true }).click()
  await expect(page.locator('.event-goal')).toHaveCount(4)
  await expect(page.getByLabel('Todos os lances', { exact: true })).toHaveCount(0)
  await expect(page.locator('.event-substitution .sub-enter')).toContainText(incoming.name)
  await expect(page.locator('.event-substitution .sub-leave')).toContainText(outgoing.name)
  const substitutionTitle = await page.locator('.event-substitution .event-type').boundingBox()
  const incomingRow = await page.locator('.event-substitution .sub-enter').boundingBox()
  expect(incomingRow!.y).toBeGreaterThan(substitutionTitle!.y + substitutionTitle!.height)
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await page.getByRole('button', { name: 'Formação', exact: true }).click()
  await scorerKit.click()
  await expect(page.locator('.selected-player-detail')).toContainText('2 gol(s): 12′, 31′')
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.screenshot({ path: testInfo.outputPath('broadcast-desktop.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Estatísticas', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Além do placar', exact: true })).toBeVisible()
  await page.getByRole('tab', { name: 'Escalações', exact: true }).click()
  const homeBench = page.locator('.reserve-bench-column.is-home')
  const homePitch = page.locator('.match-lineup-fields > div').nth(0).locator('.pitch')
  const outgoingPitch = homePitch.getByRole('button', { name: new RegExp(outgoing.name) })
  await expect(outgoingPitch.locator('.marker-goal')).toHaveCount(1)
  await expect(outgoingPitch.locator('.marker-out')).toHaveCount(1)
  await expect(homeBench.locator('.reserve-player-row').filter({ hasText: outgoing.name })).toHaveCount(
    0,
  )
  const incomingBenchRow = homeBench.locator('.reserve-player-row').first()
  await expect(incomingBenchRow).toContainText(incoming.name)
  await expect(incomingBenchRow.locator('.marker-in')).toHaveCount(1)
  const awayPitch = page.locator('.match-lineup-fields > div').nth(1).locator('.pitch')
  const dismissedPitch = awayPitch.getByRole('button', { name: new RegExp(red.name) })
  await expect(dismissedPitch.locator('.marker-red')).toHaveCount(1)
  await expect(dismissedPitch.locator('.marker-yellow')).toHaveCount(0)
  const awayBench = page.locator('.reserve-bench-column.is-away')
  await expect(awayBench.locator('.reserve-player-row').filter({ hasText: red.name })).toHaveCount(0)
  await page.getByRole('tab', { name: 'Notas', exact: true }).click()
  await expect(page.locator('.match-rating').first()).toHaveText('8.7')
  await page.getByRole('tab', { name: 'Visão geral', exact: true }).click()
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await page.getByRole('button', { name: 'Formação', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await expect(page.locator('.arena-player')).toHaveCount(21)
  await page.screenshot({ path: testInfo.outputPath('broadcast-mobile.png'), fullPage: true })
  await page.goto('/#stats')
  await expect(page.locator('.floating-score')).toBeVisible()
  fixture.minute = 74
  fixture.home_score = 4
  await expect(page.locator('.floating-score-clock')).toContainText('74')
  await expect(page.locator('.floating-score-result')).toHaveText('4:1')
  await page.locator('.floating-score').click()
  await expect(page).toHaveURL(/#match\/4242$/)
  console.log('Novo visual da partida:', testInfo.outputDir)
  expect(errors).toEqual([])
})

test('each statistics tab shows only its own metric', async ({ page }, testInfo) => {
  const league: League = await (await page.request.get('/api/leagues/1')).json()
  const bootstrap = await (await page.request.get('/api/bootstrap')).json()
  const teams = bootstrap.teams
  const record = (
    index: number,
    goals: number,
    assists: number,
    average_rating: number,
    yellow: number,
    red: number,
  ): PlayerStats => ({
    id: teams[0].players[index].id,
    team_id: teams[0].id,
    name: teams[0].players[index].name,
    position: teams[0].players[index].position,
    goals,
    assists,
    average_rating,
    yellow,
    red,
    appearances: 2,
    minutes: 160,
    motm: goals > 1 ? 1 : 0,
  })
  const players = [
    record(9, 3, 1, 8.5, 1, 0),
    record(8, 1, 4, 7.8, 2, 1),
    record(5, 0, 0, 6.9, 0, 0),
  ]
  await page.route('**/api/leagues/1', (route) =>
    route.fulfill({ json: { ...league, players, total_goals: 4, finished_matches: 2 } }),
  )
  await page.addInitScript(() => localStorage.setItem('soccerls-league', '1'))
  await page.goto('/#stats')
  const headers = page.locator('.focused-stats-table thead th')
  await expect(headers).toHaveText(['#', 'Jogador', 'Clube', 'Posição', 'Gols'])
  await expect(page.locator('.ranking-value').first()).toHaveText('3')
  await page.getByRole('tab', { name: 'Assistências', exact: true }).click()
  await expect(headers).toHaveText(['#', 'Jogador', 'Clube', 'Posição', 'Assistências'])
  await expect(page.locator('.ranking-value').first()).toHaveText('4')
  await page.getByRole('tab', { name: 'Notas médias', exact: true }).click()
  await expect(headers).toHaveText(['#', 'Jogador', 'Clube', 'Posição', 'Nota média'])
  await expect(page.locator('.ranking-value').first()).toHaveText('8.50')
  await page.screenshot({ path: testInfo.outputPath('statistics-desktop.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Disciplina', exact: true }).click()
  await expect(headers).toHaveText(['#', 'Jogador', 'Clube', 'Posição', 'Amarelos', 'Vermelhos'])
  await page.getByRole('tab', { name: 'Melhor em campo', exact: true }).click()
  await expect(headers).toHaveText(['#', 'Jogador', 'Clube', 'Posição', 'Prêmios'])
  await page.getByRole('tab', { name: 'Artilharia', exact: true }).click()
  await page.setViewportSize({ width: 390, height: 844 })
  await expect
    .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    .toBeTruthy()
  await expect(headers).toHaveText(['#', 'Jogador', 'Clube', 'Posição', 'Gols'])
  await page.screenshot({ path: testInfo.outputPath('statistics-mobile.png'), fullPage: true })
  console.log('Novo visual das estatísticas:', testInfo.outputDir)
})
