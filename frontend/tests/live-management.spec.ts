import { expect, test } from './fixtures'
import type { Match } from '../src/types'

test('pausa, substitui manualmente, muda formação e preserva tudo ao recarregar', async ({
  page,
}) => {
  const errors: string[] = []
  page.on('pageerror', (error) => errors.push(error.message))
  const league = await (
    await page.request.post('/api/leagues', {
      data: { name: `Área técnica ${Date.now()}`, team_ids: [1, 2], double_round: false },
    })
  ).json()
  const id = league.next_match_id
  await page.addInitScript(
    (leagueId) => localStorage.setItem('soccerls-league', String(leagueId)),
    league.id,
  )
  await page.goto(`/#match/${id}`)
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await page.getByRole('button', { name: 'Pausar', exact: true }).click()
  const before: Match = await (await page.request.get(`/api/matches/${id}`)).json()
  const reserve = before.home.players.find(
    (p) => !before.home.lineup.includes(p.id) && p.position !== 'GOL',
  )!
  await page.getByRole('button', { name: 'Alterar equipe', exact: true }).click()
  const area = page.locator('.live-management')
  await area.getByLabel('Formação durante a partida', { exact: true }).selectOption('4-4-2')
  await area.getByLabel('Ataque durante a partida', { exact: true }).selectOption('Contra-ataque')
  await area.getByLabel('Defesa durante a partida', { exact: true }).selectOption('Pressão alta')
  const guide = area.getByLabel('Vantagens e desvantagens das táticas')
  await expect(guide.locator('.tactic-card')).toHaveCount(3)
  await expect(guide.locator('.tactic-card').nth(1)).toContainText('Menos posse')
  await expect(guide.locator('.tactic-card').nth(2)).toContainText('Mais cansaço')
  await area.screenshot({ path: test.info().outputPath('tactics-desktop.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await area.screenshot({ path: test.info().outputPath('tactics-mobile.png') })
  await page.setViewportSize({ width: 1440, height: 1080 })
  await area.locator('.pitch-player').nth(1).click()
  await area
    .getByRole('button', { name: `Escolher ${reserve.name} para alteração`, exact: true })
    .click()
  await expect(area.locator('.live-sub-summary')).toContainText('1/5')
  await area.getByRole('button', { name: 'Aplicar alterações na partida', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Alterações aplicadas' })).toBeVisible()
  const after: Match = await (await page.request.get(`/api/matches/${id}`)).json()
  expect(after.home.formation).toBe('4-4-2')
  expect(after.home.attack_strategy).toBe('Contra-ataque')
  expect(after.home.defense_strategy).toBe('Pressão alta')
  expect(after.frame!.fields[0].some((p) => p.id === reserve.id)).toBe(true)
  expect(after.home_score).toBe(before.home_score)
  expect(after.minute).toBe(before.minute)
  await page.screenshot({ path: test.info().outputPath('manual-changes.png'), fullPage: true })
  await page.reload()
  await page.getByRole('tab', { name: 'Escalações', exact: true }).click()
  await expect(page.locator('.match-lineup-fields .pitch')).toHaveCount(2)
  await expect(page.locator('.match-lineup-fields .pitch-player')).toHaveCount(22)
  await page.screenshot({ path: test.info().outputPath('match-lineups.png'), fullPage: true })
  await expect(page.locator('.match-lineup-fields .pitch').first()).toHaveAttribute(
    'aria-label',
    new RegExp(after.home.name),
  )
  await page.getByRole('tab', { name: 'Estatísticas', exact: true }).click()
  const bars = page.locator('.comparison-bar').first()
  const colors = await bars
    .locator('i')
    .evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).backgroundColor))
  expect(colors[0]).not.toBe(colors[1])
  await page.getByRole('tab', { name: 'Visão geral', exact: true }).click()
  await page.getByRole('button', { name: 'Continuar', exact: true }).click()
  await page.getByRole('button', { name: 'Ir ao resultado', exact: true }).click()
  await expect(page.getByText('Resultado confirmado', { exact: true })).toBeVisible()
  expect(errors).toEqual([])
})

test('pênaltis têm câmera própria, preparação sem revelar resultado e placar de cobranças', async ({
  page,
}) => {
  test.setTimeout(60000)
  const base: Match = await (await page.request.get('/api/matches/1')).json()
  const { home, away } = base
  const fields = [home, away].map((team) =>
    team.lineup.map((id, slot) => ({ id: id!, slot, energy: 65, yellow: 0, x: 50, y: 50 })),
  )
  const fixture: Match = {
    ...base,
    id: 77777,
    status: 'live',
    paused: 1,
    minute: 96,
    step_seconds: 6,
    frame_progress: 0.4,
    events: [
      {
        minute: 95,
        type: 'shootout_start',
        team_id: null,
        player_id: null,
        player_name: null,
        text: 'Pênaltis',
      },
      {
        minute: 96,
        type: 'shootout_ready',
        team_id: home.id,
        player_id: home.players[9].id,
        player_name: home.players[9].name,
        text: 'Preparação',
      },
    ],
    frame: {
      minute: 96,
      score: [0, 0],
      stats: [{ possession: 50 }, { possession: 50 }],
      fields,
      shootout: [0, 0],
      tracking: {
        ball: { x: 88, y: 50 },
        path: [{ x: 88, y: 50 }],
        possession_team_id: home.id,
        carrier_id: home.players[9].id,
        phase: 'Preparação da cobrança',
        event_type: 'shootout_ready',
        attack_direction: 1,
        penalty: {
          stage: 'setup',
          shootout: true,
          team_id: home.id,
          taker_id: home.players[9].id,
          taker_name: home.players[9].name,
          keeper_name: away.players[0].name,
          converted: null,
          shot_lane: 0,
          keeper_lane: 0,
        },
      },
    },
  }
  await page.route('**/api/matches/77777', (route) => route.fulfill({ json: fixture }))
  await page.goto('/#match/77777')
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  const scene = page.locator('.penalty-broadcast')
  await expect(scene).toHaveAttribute('data-stage', 'setup')
  await expect(scene.locator('.penalty-stadium')).toBeVisible()
  await expect(scene.locator('.shootout-board')).toBeVisible()
  await expect(scene.locator('.shootout-round')).toHaveCount(0)
  await expect(scene.locator('.penalty-result')).toHaveCount(0)
  await page.screenshot({ path: test.info().outputPath('penalty-desktop.png'), fullPage: true })
  fixture.minute = 97
  fixture.frame!.minute = 97
  fixture.paused = 0
  fixture.frame!.tracking!.penalty!.stage = 'result'
  fixture.frame!.tracking!.penalty!.converted = true
  fixture.frame!.tracking!.penalty!.shot_lane = -1
  fixture.frame!.tracking!.penalty!.keeper_lane = 1
  fixture.frame!.tracking!.penalty!.shot_height = 'high'
  fixture.frame!.tracking!.penalty!.outcome = 'goal'
  fixture.frame!.shootout = [1, 0]
  fixture.events.push({
    minute: 97,
    type: 'shootout_goal',
    team_id: home.id,
    player_id: home.players[9].id,
    player_name: home.players[9].name,
    text: 'Gol de pênalti!',
    kick: fixture.frame!.tracking!.penalty!,
  })
  await expect(scene).toHaveAttribute('data-stage', 'result', { timeout: 10000 })
  await expect(scene.locator('.shootout-mark.scored')).toHaveCount(1)
  await expect(scene.locator('.shootout-kick-home')).toContainText(home.players[9].name)
  await expect(scene.locator('.penalty-impact')).toHaveAttribute('data-outcome', 'goal')
  await expect(scene.locator('.penalty-contestants')).toContainText('Esquerda · alto')
  await expect(scene.locator('.penalty-contestants')).toContainText('Pulou à direita')
  await scene.screenshot({ path: test.info().outputPath('impact.png') })
  await page.setViewportSize({ width: 390, height: 844 })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await page.screenshot({ path: test.info().outputPath('penalty-mobile.png'), fullPage: true })
  await page.getByRole('tab', { name: 'Visão geral', exact: true }).click()
  await page.getByRole('button', { name: 'Rever cobrança' }).click()
  const replay = page.getByRole('dialog')
  await expect(replay.locator('.penalty-impact')).toHaveAttribute('transform', 'translate(193 106)')
  await page.keyboard.press('Escape')
  await expect(replay).toHaveCount(0)
  await page.emulateMedia({ reducedMotion: 'no-preference' })
  fixture.frame_progress = 0.12
  fixture.paused = 1
  await page.reload()
  await page.getByRole('tab', { name: 'Simulação', exact: true }).click()
  await expect(scene.locator('.penalty-ball')).toBeVisible()
  await expect(page.locator('.shootout-score')).toContainText('0 × 0')
  await expect(page.locator('.kick-replay')).toHaveCount(0)
  await expect(scene.locator('.penalty-impact')).toHaveCount(0)
  fixture.frame_progress = 0.8
  await expect(scene.locator('.penalty-impact')).toBeVisible()
  await expect(page.locator('.shootout-score')).toContainText('1 × 0')
  // A save and a wide shot should land on different sides of the post.
  fixture.frame!.tracking!.penalty!.converted = false
  fixture.frame!.tracking!.penalty!.keeper_lane = -1
  fixture.frame!.tracking!.penalty!.outcome = 'save'
  fixture.frame!.shootout = [0, 0]
  fixture.events.at(-1)!.type = 'shootout_miss'
  await expect(scene.locator('.penalty-impact')).toHaveAttribute('data-outcome', 'save')
  await scene.screenshot({ path: test.info().outputPath('save.png') })
  fixture.frame!.tracking!.penalty!.outcome = 'wide'
  await expect(scene.locator('.penalty-impact')).toHaveAttribute('transform', 'translate(91 106)')
  await expect(scene.locator('.penalty-result')).toContainText('PARA FORA!')
})

test('alterar equipe pausa, aceita arraste e retoma os dois times com um comando', async ({
  page,
}) => {
  const league = await (
    await page.request.post('/api/leagues', {
      data: { name: 'Arraste ' + Date.now(), team_ids: [1, 2], double_round: false },
    })
  ).json()
  await page.addInitScript((id) => localStorage.setItem('soccerls-league', String(id)), league.id)
  const id = league.next_match_id
  await page.goto('/#match/' + id)
  await page.getByRole('button', { name: 'Simular jogo', exact: true }).click()
  await page.getByRole('button', { name: 'Alterar equipe', exact: true }).click()
  const area = page.locator('.live-management')
  await expect(area).toBeVisible()
  const match: Match = await (await page.request.get('/api/matches/' + id)).json()
  expect(match.paused).toBe(1)
  const sub = match.home.players
    .filter((p) => p.position !== 'GOL' && !match.home.lineup.includes(p.id))
    .sort((a, b) => b.ability - a.ability)[0]
  const reserve = area.getByRole('button', { name: 'Escolher ' + sub.name + ' para alteração' })
  const players = area.locator('.pitch-player')
  const starter = match.home.players.find((p) => p.id === match.home.lineup[1])!
  await players.nth(1).dragTo(players.nth(2))
  await expect(players.nth(2)).toHaveAccessibleName(new RegExp(starter.name))
  await area.getByRole('button', { name: 'Desfazer última alteração' }).click()
  await expect(players.nth(1)).toHaveAccessibleName(new RegExp(starter.name))
  await reserve.dragTo(players.nth(1))
  await expect(players.nth(1)).toHaveAccessibleName(new RegExp(sub.name))
  await expect(area.locator('.live-sub-summary')).toContainText('1/5')
  await area.screenshot({ path: test.info().outputPath('drag.png') })
  await area.locator('.team-switch button').last().click()
  await area.getByLabel('Postura durante a partida').selectOption('Defensiva')
  await page.setViewportSize({ width: 390, height: 844 })
  await area.locator('.team-switch button').first().click()
  await expect(players.nth(1)).toHaveAccessibleName(new RegExp(sub.name))
  await area.screenshot({ path: test.info().outputPath('drag-mobile.png') })
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(
    true,
  )
  await area.getByRole('button', { name: 'Aplicar e continuar' }).click()
  await expect(area).toHaveCount(0)
  const after: Match = await (await page.request.get('/api/matches/' + id)).json()
  expect(after.paused).toBe(0)
  expect(after.away.mentality).toBe('Defensiva')
  expect(after.frame!.fields[0].find((p) => p.slot === 1)?.id).toBe(sub.id)
  await page.getByRole('button', { name: 'Ir ao resultado', exact: true }).click()
})
