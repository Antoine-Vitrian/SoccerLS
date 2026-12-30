import Konva from 'konva'
import type { Match, TrackingFrame, Bootstrap, Team, Player } from './types'
import { matchColors } from './matchColors'

type Point = { x: number; y: number }
type Actor = {
  group: Konva.Group
  halo: Konva.Circle
  name: Konva.Text
  ring: Konva.Arc
  position: Point
  key: string
  side: number
  goalkeeper: boolean
}
type Options = { names: boolean; trail: boolean; selected: string; motion: boolean }
const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))
const mix = (a: Point, b: Point, p: number): Point => ({
  x: a.x + (b.x - a.x) * p,
  y: a.y + (b.y - a.y) * p,
})
const keyFor = (team: Team, id: string) => `${team.id}:${id}`

export const radarColors = matchColors

export function previewFrame(match: Match, formations: Bootstrap['formations']): TrackingFrame {
  const teams = [match.home, match.away]
  return {
    minute: match.minute,
    fields: teams.map((team, side) =>
      (
        match.frame?.fields[side] ||
        team.lineup.flatMap((id, slot) => (id ? [{ id, slot, energy: 100, yellow: 0 }] : []))
      ).map((entry) => {
        const slot = formations[team.formation][entry.slot]
        const x = entry.slot === 0 ? 5 : 6 + (100 - slot.y) * 0.47
        return { ...entry, x: side === 0 ? x : 100 - x, y: slot.x }
      }),
    ),
    tracking: {
      ball: { x: 50, y: 50 },
      path: [{ x: 50, y: 50 }],
      possession_team_id: match.home.id,
      carrier_id: null,
      phase: match.status === 'scheduled' ? 'Aguardando o apito inicial' : 'Visão tática',
      event_type: 'kickoff',
      attack_direction: 1,
    },
  }
}

export class RadarScene {
  private stage: Konva.Stage
  private background: Konva.Layer
  private actors: Konva.Layer
  private grass: Konva.Group
  private ball: Konva.Group
  private ballHalo: Konva.Circle
  private trail: Konva.Line
  private trace: Konva.Line
  private targetLabel: Konva.Label
  private segment = -1
  private activeMinute = -1
  private ballPath: Point[] = []
  private flight = 1
  private segmentCuts: number[] = []
  private hovered = ''
  private players = new Map<string, Actor>()
  private observer: ResizeObserver
  private visibility: IntersectionObserver
  private animation: Konva.Animation
  private visible = true
  private portrait = false
  private running = false
  private lastMinute = -1
  private queue: TrackingFrame[] = []
  private target: TrackingFrame | null = null
  private starts = new Map<string, Point>()
  private ballPosition: Point = { x: 50, y: 50 }
  private elapsed = 0
  private broadcastProgress = 0
  private duration = 800
  private halftimeMinute = 45
  private colors: string[]
  private options: Options = {
    names: false,
    trail: true,
    selected: '',
    motion: !window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  }
  private teams: Team[]
  private current: TrackingFrame | null = null

  constructor(
    private container: HTMLDivElement,
    match: Match,
    private onPick: (team: Team, player: Player) => void,
    private onSegment: (minute: number, segment: number) => void,
  ) {
    this.teams = [match.home, match.away]
    this.colors = radarColors(match)
    this.stage = new Konva.Stage({ container, width: 1170, height: 800 })
    this.background = new Konva.Layer({ listening: false })
    this.actors = new Konva.Layer()
    this.stage.add(this.background, this.actors)
    this.grass = this.drawPitch()
    this.trail = new Konva.Line({
      stroke: '#f1ffd8',
      strokeWidth: 2.6,
      opacity: 0.55,
      lineCap: 'round',
      lineJoin: 'round',
      dash: [5, 7],
      listening: false,
    })
    this.trace = new Konva.Line({
      stroke: '#ddff93',
      strokeWidth: 4,
      lineCap: 'round',
      opacity: 0.9,
      shadowColor: '#aeff75',
      shadowBlur: 8,
      listening: false,
    })
    this.targetLabel = new Konva.Label({ listening: false, visible: false })
    this.targetLabel.add(
      new Konva.Tag({
        fill: '#051827',
        cornerRadius: 6,
        pointerDirection: 'down',
        pointerWidth: 10,
        pointerHeight: 6,
        shadowColor: '#02100e',
        shadowBlur: 6,
      }),
      new Konva.Text({
        padding: 6,
        fill: '#eeffce',
        fontSize: 16,
        fontStyle: 'bold',
        fontFamily: 'Arial',
      }),
    )
    this.actors.add(this.trail, this.trace, this.targetLabel)
    this.ball = new Konva.Group({ listening: false })
    this.ballHalo = new Konva.Circle({ radius: 16, fill: '#f4ffc2', opacity: 0.21 })
    this.ball.add(
      this.ballHalo,
      new Konva.Circle({
        radius: 8,
        fill: '#ffffff',
        stroke: '#102032',
        strokeWidth: 1.4,
        shadowColor: '#000000',
        shadowBlur: 8,
        shadowOpacity: 0.6,
        shadowOffsetY: 3,
      }),
      new Konva.RegularPolygon({ sides: 5, radius: 3.6, fill: '#203044' }),
    )
    this.actors.add(this.ball)
    this.animation = new Konva.Animation(() => {
      if (this.running && this.target) this.tick(0, true)
    }, this.actors)
    this.observer = new ResizeObserver(() => this.resize())
    this.observer.observe(container)
    this.visibility = new IntersectionObserver(([entry]) => {
      const returning = entry.isIntersecting && !this.visible
      this.visible = entry.isIntersecting
      if (returning && this.target) {
        this.elapsed = this.broadcastProgress * this.duration
        this.tick(0, true)
      }
      this.syncAnimation()
    })
    this.visibility.observe(container)
    document.addEventListener('visibilitychange', this.syncAnimation)
    this.resize()
  }

  private drawPitch() {
    this.background.add(new Konva.Rect({ width: 1170, height: 1170, fill: '#081b20' }))
    const pitch = new Konva.Group()
    this.background.add(pitch)
    pitch.add(
      new Konva.Rect({
        x: -25,
        y: -25,
        width: 1100,
        height: 730,
        fill: '#123b30',
        cornerRadius: 10,
      }),
    )
    for (let i = 0; i < 14; i++)
      pitch.add(
        new Konva.Rect({
          x: i * 75,
          y: 0,
          width: 75,
          height: 680,
          fill: i % 2 ? '#167254' : '#1b805d',
        }),
      )
    for (let i = 0; i < 68; i++)
      pitch.add(
        new Konva.Line({
          points: [0, i * 10, 1050, i * 10],
          stroke: '#ffffff',
          opacity: 0.015,
          strokeWidth: 1,
        }),
      )
    pitch.add(
      new Konva.Rect({
        width: 1050,
        height: 680,
        fillRadialGradientStartPoint: { x: 525, y: 340 },
        fillRadialGradientEndPoint: { x: 525, y: 340 },
        fillRadialGradientStartRadius: 40,
        fillRadialGradientEndRadius: 635,
        fillRadialGradientColorStops: [0, '#baffca12', 0.56, '#09282108', 1, '#01162180'],
      }),
    )
    const line = { stroke: '#e4f7e3', strokeWidth: 2.4, opacity: 0.66 }
    pitch.add(
      new Konva.Rect({ width: 1050, height: 680, ...line }),
      new Konva.Line({ points: [525, 0, 525, 680], ...line }),
      new Konva.Circle({ x: 525, y: 340, radius: 91.5, ...line }),
      new Konva.Circle({ x: 525, y: 340, radius: 3, fill: '#e4f7e3' }),
    )
    for (const right of [false, true]) {
      pitch.add(
        new Konva.Rect({ x: right ? 885 : 0, y: 138.4, width: 165, height: 403.2, ...line }),
        new Konva.Rect({ x: right ? 995 : 0, y: 248.4, width: 55, height: 183.2, ...line }),
        new Konva.Circle({
          x: right ? 940 : 110,
          y: 340,
          radius: 3,
          fill: '#e4f7e3',
          opacity: 0.7,
        }),
        new Konva.Arc({
          x: right ? 940 : 110,
          y: 340,
          innerRadius: 91,
          outerRadius: 93,
          angle: 106,
          rotation: right ? 127 : 307,
          fill: '#e4f7e3',
          opacity: 0.6,
        }),
      )
      const netX = right ? 1050 : -23
      pitch.add(
        new Konva.Rect({
          x: netX,
          y: 303.4,
          width: 23,
          height: 73.2,
          fill: '#ffffff12',
          stroke: '#e9f4fa',
          strokeWidth: 2,
        }),
      )
      for (let i = 1; i < 8; i++)
        pitch.add(
          new Konva.Line({
            points: [netX, 303.4 + i * 9, netX + 23, 303.4 + i * 9],
            stroke: '#ffffff',
            opacity: 0.22,
            strokeWidth: 1,
          }),
        )
      for (let i = 1; i < 4; i++)
        pitch.add(
          new Konva.Line({
            points: [netX + i * 6, 303.4, netX + i * 6, 376.6],
            stroke: '#ffffff',
            opacity: 0.22,
            strokeWidth: 1,
          }),
        )
    }
    for (const [x, y, rotation] of [
      [0, 0, 0],
      [1050, 0, 90],
      [1050, 680, 180],
      [0, 680, 270],
    ])
      pitch.add(
        new Konva.Arc({
          x,
          y,
          innerRadius: 9,
          outerRadius: 11,
          angle: 90,
          rotation,
          fill: '#e4f7e3',
          opacity: 0.65,
        }),
      )
    return pitch
  }

  private point(p: Point): Point {
    return this.portrait
      ? { x: 60 + p.y * 6.8, y: 60 + (100 - p.x) * 10.5 }
      : { x: 60 + p.x * 10.5, y: 60 + p.y * 6.8 }
  }

  private resize() {
    const shell = this.container.parentElement
    const available = Math.max(240, shell?.clientWidth || this.container.clientWidth)
    this.portrait = available < 560
    const width = Math.min(this.portrait ? 460 : 720, available)
    const baseWidth = this.portrait ? 800 : 1170
    const baseHeight = this.portrait ? 1170 : 800
    const scale = width / baseWidth
    this.stage.size({ width, height: baseHeight * scale })
    this.stage.scale({ x: scale, y: scale })
    this.grass.position({ x: 60, y: this.portrait ? 1110 : 60 })
    this.grass.rotation(this.portrait ? -90 : 0)
    if (this.portrait) {
      this.actors.clip({ x: 60, y: 60, width: 680, height: 1050 })
    } else {
      this.actors.clip({ x: 60, y: 60, width: 1050, height: 680 })
    }
    this.renderPositions()
    this.stage.batchDraw()
  }

  private makeActor(team: Team, player: Player, side: number, goalkeeper: boolean) {
    const key = keyFor(team, player.id)
    const group = new Konva.Group()
    const color = goalkeeper ? (side === 0 ? '#ffcf69' : '#74e5ce') : this.colors[side]
    const halo = new Konva.Circle({
      radius: 20,
      stroke: '#eaffad',
      strokeWidth: 1.5,
      dash: [5, 4],
      opacity: 0.55,
      visible: false,
      listening: false,
    })
    const circle = new Konva.Circle({
      radius: 15,
      fill: color,
      stroke: side === 0 ? '#ffffff' : '#17263e',
      strokeWidth: 2.5,
      shadowColor: '#000000',
      shadowBlur: 5,
      shadowOpacity: 0.35,
      shadowOffsetY: 3,
    })
    const rgb = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16))
    const ink = rgb[0] * 0.299 + rgb[1] * 0.587 + rgb[2] * 0.114 > 140 ? '#0b1c29' : '#ffffff'
    const number = new Konva.Text({
      x: -20,
      y: -8,
      width: 40,
      text: String(player.number),
      align: 'center',
      fill: ink,
      fontSize: 16,
      fontStyle: 'bold',
      listening: false,
    })
    const name = new Konva.Text({
      x: -65,
      y: 23,
      width: 130,
      text: player.name.split(' ').slice(-1)[0],
      align: 'center',
      fill: '#ffffff',
      fontSize: 15,
      fontStyle: 'bold',
      shadowColor: '#000000',
      shadowBlur: 4,
      listening: false,
      visible: false,
    })
    const ring = new Konva.Arc({
      innerRadius: 17,
      outerRadius: 19,
      angle: 360,
      rotation: -90,
      fill: '#bdff99',
      opacity: 0.7,
      listening: false,
      visible: false,
    })
    group.add(halo, ring)
    if (goalkeeper) {
      group.add(
        new Konva.Line({
          points: [-24, 1, 24, 1],
          stroke: color,
          strokeWidth: 7,
          lineCap: 'round',
          listening: false,
        }),
        new Konva.Circle({ x: -25, y: 1, radius: 4, fill: '#f5f8e6', listening: false }),
        new Konva.Circle({ x: 25, y: 1, radius: 4, fill: '#f5f8e6', listening: false }),
      )
    }
    group.add(circle, number, name)
    group.on('click tap', () => this.onPick(team, player))
    group.on('mouseenter', () => {
      this.container.style.cursor = 'pointer'
      this.hovered = key
      name.visible(true)
      this.actors.batchDraw()
    })
    group.on('mouseleave', () => {
      this.container.style.cursor = ''
      this.hovered = ''
      name.visible(this.options.names || this.options.selected === key)
      this.actors.batchDraw()
    })
    this.actors.add(group)
    const actor: Actor = {
      group,
      halo,
      name,
      ring,
      position: { x: 50, y: 50 },
      key,
      side,
      goalkeeper,
    }
    this.players.set(key, actor)
    return actor
  }

  apply(match: Match, frames: TrackingFrame[]) {
    const target = frames.at(-1)
    if (!target) return
    const previous = this.current
    this.running = match.status === 'live' && !match.paused
    const changed = this.lastMinute !== target.minute
    const first = this.lastMinute < 0
    this.current = target
    this.broadcastProgress = clamp(match.frame_progress ?? 0, 0, 1)
    this.halftimeMinute = 45 + (match.first_half_added ?? 0)
    const changedTeam =
      !changed &&
      previous?.fields.some((field, side) =>
        field.some((p, i) => target.fields[side][i]?.id !== p.id),
      )
    const pitchPenalty = (frame: TrackingFrame) =>
      Boolean(
        frame.tracking.penalty &&
        !frame.tracking.penalty.shootout &&
        frame.tracking.actions?.some((action) => action.kind === 'foul'),
      )
    if (
      first &&
      !this.running &&
      match.status === 'live' &&
      this.options.motion &&
      !target.tracking.penalty
    ) {
      this.queue = [target]
      this.duration = Math.max(65, (match.step_seconds ?? 1.8) * 1000)
      this.beginNext()
      this.elapsed = clamp(match.frame_progress ?? 0, 0, 1) * this.duration
      this.tick(0, true)
    } else if (
      changedTeam ||
      match.status !== 'live' ||
      !this.options.motion ||
      (target.tracking.penalty && !pitchPenalty(target)) ||
      (!this.running && changed)
    ) {
      this.queue = []
      this.target = null
      this.setFrame(target, true)
    } else if (changed || first) {
      // The broadcast queue supplies consecutive scenes. Finish the final touch first.
      if (this.target && this.elapsed < this.duration) this.tick(this.duration - this.elapsed)
      this.queue = [target]
      this.duration = Math.max(65, (match.step_seconds ?? 1.8) * 1000)
      const previousFrame = frames.find((frame) => frame.minute === target.minute - 1)
      if (previousFrame && (first || target.minute - this.lastMinute > 1))
        this.setFrame(previousFrame, true)
      this.beginNext()
      this.elapsed = clamp(match.frame_progress ?? 0, 0, 1) * this.duration
      this.tick(0, true)
    } else if (this.running && this.options.motion) {
      this.duration = Math.max(65, (match.step_seconds ?? 1.8) * 1000)
      if (!this.target && this.current) {
        this.queue = [this.current]
        this.beginNext()
        this.elapsed = clamp(this.broadcastProgress, 0, 1) * this.duration
      }
      if (this.target) {
        this.elapsed = clamp(this.broadcastProgress, 0, 1) * this.duration
        this.tick(0, true)
      }
    }
    this.lastMinute = target.minute
    this.syncAnimation()
    if (!this.running || !this.target) {
      this.renderPositions()
      this.actors.batchDraw()
    }
  }

  private setFrame(frame: TrackingFrame, snap: boolean) {
    const active = new Set<string>()
    frame.fields.forEach((field, side) =>
      field.forEach((entry) => {
        const team = this.teams[side]
        const player = team.players.find((p) => p.id === entry.id)
        if (!player) return
        const key = keyFor(team, player.id)
        active.add(key)
        const actor = this.players.get(key) || this.makeActor(team, player, side, entry.slot === 0)
        actor.group.visible(true)
        actor.ring.angle(entry.energy * 3.6)
        if (snap || !this.starts.has(key)) actor.position = { x: entry.x ?? 50, y: entry.y ?? 50 }
        actor.name.visible(
          this.options.names || this.options.selected === key || key === this.hovered,
        )
        actor.ring.visible(this.options.selected === key)
      }),
    )
    this.players.forEach((actor, key) => actor.group.visible(active.has(key)))
    if (snap) {
      this.players.forEach((actor) => actor.group.rotation(0))
      this.ballPosition = { ...frame.tracking.ball }
      this.ballPath = frame.tracking.path
      this.flight = 1
      this.updateSegment(frame, Math.max(0, this.ballPath.length - 2))
    }
    this.targetLabel.moveToTop()
    this.ball.moveToTop()
  }

  private updateSegment(frame: TrackingFrame, segment: number) {
    if (this.activeMinute === frame.minute && this.segment === segment) return
    this.activeMinute = frame.minute
    this.segment = segment
    this.onSegment(frame.minute, segment)
  }

  private beginNext() {
    this.target = this.queue.shift() || null
    this.elapsed = 0
    this.starts.clear()
    this.players.forEach((actor, key) => this.starts.set(key, { ...actor.position }))
    if (this.target) {
      this.setFrame(this.target, false)
      this.ballPath = this.target.tracking.path.map((point) => ({ ...point }))
      if (this.ballPath.length === 1) this.ballPath.push(this.target.tracking.ball)
      this.flight = 0
      const weights = this.target.tracking.actions?.map((a) => a.duration || 1) || []
      const total = weights.reduce((sum, value) => sum + value, 0) || 1
      this.segmentCuts = [0]
      weights.forEach((weight) => this.segmentCuts.push(this.segmentCuts.at(-1)! + weight / total))
      if (this.target.tracking.reset) {
        this.target.fields.flat().forEach((entry) => {
          const actor = [...this.players.values()].find((p) => p.key.endsWith(':' + entry.id))
          const initial = this.target?.tracking.player_paths?.[entry.id]?.[0]
          if (actor && initial) {
            actor.position = { ...initial }
            this.starts.set(actor.key, { ...initial })
          }
        })
        this.ballPath[0] = this.target.tracking.path[0]
      }
      this.updateSegment(this.target, 0)
    }
  }

  // A short ground pass stays straight. Lofted balls follow a shallow curve.
  private flightPoint(t: number): Point {
    const start = this.ballPath[this.segment],
      end = this.ballPath[this.segment + 1]
    const spot = mix(start, end, t)
    const kind = (this.target || this.current)?.tracking.actions?.[this.segment]?.kind
    // After a goal the ball travels back to the centre spot for the restart.
    if (kind === 'center_reset') return mix(start, end, t * t * (3 - 2 * t))
    if (kind === 'goal_kick_setup') return t < 0.42 ? start : end
    if (kind === 'corner_setup') return mix(start, end, Math.min(1, t / 0.45))
    const bend = [
      'carry',
      'hold',
      'corner_setup',
      'foul',
      'offside',
      'kickoff',
      'throw_in',
      'throw_in_setup',
      'deflection',
    ].includes(kind || '')
      ? 0
      : Math.sin(Math.PI * t) *
        Math.min(4, Math.max(0, Math.hypot(end.x - start.x, (end.y - start.y) * 0.65) - 17) * 0.14)
    return { x: spot.x, y: spot.y - bend }
  }

  private tick(delta: number, force = false) {
    if (
      (!force && !this.running) ||
      !this.options.motion ||
      (!force && !this.visible) ||
      document.hidden ||
      !this.target
    )
      return false
    if (!force) this.elapsed += delta
    const p = clamp(this.elapsed / this.duration, 0, 1)
    const frame = this.target
    const count = this.ballPath.length - 1
    if (count < 1) {
      this.beginNext()
      return true
    }
    const weighted = this.segmentCuts.length === count + 1
    const segment =
      p >= 1
        ? count - 1
        : weighted
          ? Math.min(
              count - 1,
              Math.max(0, this.segmentCuts.findIndex((v, i) => i > 0 && p < v) - 1),
            )
          : Math.min(count - 1, Math.floor(p * count))
    const local =
      p >= 1
        ? 1
        : weighted
          ? clamp(
              (p - this.segmentCuts[segment]) /
                (this.segmentCuts[segment + 1] - this.segmentCuts[segment]),
              0,
              1,
            )
          : Math.min(1, p * count - segment)
    this.updateSegment(frame, segment)
    frame.fields.forEach((field, side) =>
      field.forEach((entry) => {
        const key = keyFor(this.teams[side], entry.id)
        const actor = this.players.get(key)
        if (actor) {
          const path = frame.tracking.player_paths?.[entry.id]
          if (path?.[segment] && path[segment + 1]) {
            const action = frame.tracking.actions?.[segment]
            const isCarrier = action?.kind === 'carry' && action.from_id === entry.id
            const receiving = action?.to_id === entry.id && !isCarrier
            const t = receiving ? Math.min(1, local / 0.96) : local
            const eased = isCarrier ? t : t * (0.65 + 0.35 * t * (3 - 2 * t))
            actor.position = mix(path[segment], path[segment + 1], eased)
            const dive = path[segment + 1].y - path[segment].y
            actor.group.rotation(
              actor.goalkeeper &&
                action?.keeper_id === entry.id &&
                ['save', 'goal', 'shot'].includes(action.kind)
                ? Math.sin(local * Math.PI) * clamp(dive * 9, -78, 78)
                : 0,
            )
            return
          }
          // A receiver reaches his spot just before the ball arrives.
          const arrival =
            frame.tracking.actions?.findIndex(
              (a) =>
                a.to_id === entry.id &&
                (a.kind === 'save'
                  ? a.team_id !== this.teams[side].id
                  : a.team_id === this.teams[side].id),
            ) ?? -1
          const t = arrival < 0 ? p : Math.min(1, (p * count) / (arrival + 0.79))
          const eased = t * t * (3 - 2 * t)
          actor.position = mix(
            this.starts.get(key) || { x: entry.x ?? 50, y: entry.y ?? 50 },
            { x: entry.x ?? 50, y: entry.y ?? 50 },
            eased,
          )
        }
      }),
    )
    this.flight = local
    this.ballPosition = this.flightPoint(this.flight)
    const action = frame.tracking.actions?.[segment]
    if (action?.kind === 'carry' && action.from_id) {
      const carrier = this.players.get(
        keyFor(this.teams[action.team_id === this.teams[0].id ? 0 : 1], action.from_id),
      )
      if (carrier) {
        const direction =
          action.team_id === this.teams[0].id
            ? frame.minute <= this.halftimeMinute
              ? 1
              : -1
            : frame.minute <= this.halftimeMinute
              ? -1
              : 1
        this.ballPosition = {
          x: carrier.position.x + direction * (1.2 + Math.sin(local * Math.PI * 4) * 0.3),
          y: carrier.position.y + 0.4,
        }
      }
    }
    this.ball.rotation(this.ball.rotation() + (force ? 0.45 : delta * 0.2))
    this.renderPositions(frame)
    if (p >= 1) {
      if (this.queue.length) this.beginNext()
      else this.elapsed = this.duration
    }
    return true
  }

  private renderPositions(frame = this.target || this.current) {
    const tracking = frame?.tracking
    const action = tracking?.actions?.[this.segment]
    const teamId = action?.team_id ?? tracking?.possession_team_id
    const side = this.teams[0].id === teamId ? 0 : 1
    const receiver =
      action?.to_team_id !== undefined
        ? Number(action.to_team_id === this.teams[1].id)
        : action?.kind === 'save'
          ? 1 - side
          : side
    const id = action ? action.to_id || action.from_id : tracking?.carrier_id
    const focus = id ? this.players.get(keyFor(this.teams[receiver], id)) : null
    const scale = this.portrait ? 1.4 : 1
    this.players.forEach((actor) => {
      actor.group.position(this.point(actor.position))
      actor.group.scale({ x: scale, y: scale })
      actor.halo.visible(actor === focus || this.options.selected === actor.key)
      actor.name.visible(
        actor !== focus &&
          (this.options.names || this.options.selected === actor.key || this.hovered === actor.key),
      )
      actor.halo.radius(actor === focus ? 20 + Math.sin(this.flight * Math.PI) * 3 : 20)
    })
    // Nome da jogada já aparece na faixa acima do campo — evita etiqueta flutuante sobre o gramado.
    this.targetLabel.visible(false)
    this.ball.position(this.point(this.ballPosition))
    this.ball.scale({ x: scale, y: scale })
    this.ballHalo.visible(this.running)
    const showPath =
      this.options.trail &&
      !!this.ballPath[this.segment + 1] &&
      !!action &&
      !['goal_kick_setup', 'corner_setup'].includes(action.kind)
    this.trail.visible(showPath)
    this.trace.visible(showPath)
    if (showPath) {
      const sample = (from: number, to: number) =>
        Array.from({ length: 13 }, (_, i) => {
          const pt = this.point(this.flightPoint(from + ((to - from) * i) / 12))
          return [pt.x, pt.y]
        }).flat()
      this.trail.points(sample(0, 1))
      this.trace.points(sample(Math.max(0, this.flight - 0.32), this.flight))
      this.trace.stroke(['goal', 'save', 'shot'].includes(action.kind) ? '#ffcb68' : '#ddff93')
    }
  }

  setOptions(options: Options) {
    this.options = options
    if (!options.motion && this.current) {
      this.queue = []
      this.target = null
      this.setFrame(this.current, true)
    }
    if (this.current) this.setFrame(this.target || this.current, false)
    this.syncAnimation()
    this.renderPositions()
    this.actors.batchDraw()
  }

  private syncAnimation = () => {
    if (this.running && this.options.motion && this.visible && !document.hidden)
      this.animation.start()
    else this.animation.stop()
  }

  destroy() {
    this.animation.stop()
    this.observer.disconnect()
    this.visibility.disconnect()
    document.removeEventListener('visibilitychange', this.syncAnimation)
    this.stage.destroy()
  }
}
