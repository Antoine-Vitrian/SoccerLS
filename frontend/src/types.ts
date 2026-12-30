export type Player = {
  source_team_id?: number | null
  id: string
  name: string
  number: number
  age: number
  position: string
  ability: number
  captain: boolean
  penalty_order: number
  free_kick_taker?: boolean
  corner_taker?: boolean
  foot: string
  nationality: string
}
export type Kit = {
  design:
    | 'plain'
    | 'stripes'
    | 'hoops'
    | 'sash'
    | 'half'
    | 'quarters'
    | 'chest'
    | 'chevron'
    | 'pinstripes'
    | 'sleeves'
  primary: string
  secondary: string
  accent: string
}
export type Team = {
  kind?: 'club' | 'national'
  id: number
  name: string
  sigla?: string
  short_name: string
  city: string
  country: string
  stadium: string
  coach: string
  coach_country?: string
  assistant_coach?: string
  assistant_coach_country?: string
  color: string
  home_kit?: Kit
  away_kit?: Kit
  gk_kit?: Kit
  logo: string | null
  formation: string
  mentality: string
  attack_strategy: string
  defense_strategy: string
  players: Player[]
  lineup: (string | null)[]
  rating: number
  ready_error: string | null
  unavailable?: Player[]
}
export type Slot = { position: string; x: number; y: number }
export type Bootstrap = {
  teams: Team[]
  leagues: LeagueMeta[]
  formations: Record<string, Slot[]>
  positions: string[]
}
export type MatchSummary = {
  first_half_added?: number
  first_leg_id?: number | null
  leg?: number
  leg_count?: number
  tie_size?: number
  neutral?: number
  id: number
  league_id: number
  round: number
  home_id: number
  away_id: number
  status: string
  minute: number
  home_score: number
  away_score: number
  speed: number
  paused: number
  duration: number
  stage: string
  group_name: string | null
  winner_id: number | null
  shootout_home: number | null
  shootout_away: number | null
}
export type Standing = {
  team_id: number
  points: number
  played: number
  won: number
  drawn: number
  lost: number
  gf: number
  ga: number
  gd: number
  form: string[]
}
export type PlayerStats = {
  id: string
  team_id: number
  name: string
  position: string
  goals: number
  assists: number
  yellow: number
  red: number
  appearances: number
  minutes: number
  average_rating: number
  motm: number
}
export type CompetitionSettings = {
  knockout_legs: number
  final_legs: number
  playoff_teams: number
  third_place: boolean
  neutral_venue: boolean
  final_neutral: boolean
  name: string
  scope: string
  country: string
  continent: string
  primary_color: string
  secondary_color: string
  logo: string | null
  format: string
  double_round: boolean
  group_count: number
  advance_per_group: number
  yellow_limit: number
  red_suspension: number
  injuries_enabled: boolean
  injury_min_rounds: number
  injury_max_rounds: number
}
export type LeagueMeta = Pick<
  CompetitionSettings,
  | 'name'
  | 'scope'
  | 'country'
  | 'continent'
  | 'primary_color'
  | 'secondary_color'
  | 'logo'
  | 'format'
> & {
  id: number
  competition_id: number
  competition_name?: string
  edition: number
  team_count: number
  team_ids: number[]
  status: string
}
export type Honors = { champion: Team; runner_up: Team; third_place?: Team }
export type Availability = {
  player_id: string
  name: string
  yellows: number
  games: number
  injury_rounds: number
  return_round: number | null
  available: boolean
}
export type TeamAvailability = {
  league_id: number
  name: string
  edition: number
  yellow_limit: number
  status: string
  players: Availability[]
}
export type PlayerRating = {
  id: string
  team_id: number
  name: string
  position: string
  minutes: number
  rating: number
  goals: number
  assists: number
  saves: number
  tackles: number
}
export type HallEntry = LeagueMeta & Honors & { completed_at: string }
export type League = CompetitionSettings & {
  id: number
  competition_id: number
  edition: number
  honors: Honors | null
  groups: { name: string; standings: Standing[] }[]
  bracket: { round: number; label: string; matches: MatchSummary[] }[]
  team_ids: number[]
  matches: MatchSummary[]
  standings: Standing[]
  players: PlayerStats[]
  next_match_id: number | null
  current_round: number
  total_rounds: number
  total_matches: number
  finished_matches: number
  total_goals: number
  status: string
  discipline: (Availability & { team_id: number })[]
}
export type MatchEvent = {
  first_half_added?: number
  added_minutes?: number
  period?: number
  minute: number
  type: string
  team_id: number | null
  player_id: string | null
  player_name: string | null
  text: string
  assist_name?: string
  out_name?: string
  out_id?: string
  second_yellow?: boolean
  penalty?: boolean
  kick?: Penalty
  reason?: string
  out_energy?: number
}
export type FieldPlayer = {
  id: string
  slot: number
  energy: number
  yellow: number
  x?: number
  y?: number
}
export type BallAction = {
  kind:
    | 'pass'
    | 'carry'
    | 'recovery'
    | 'tackle'
    | 'goal'
    | 'save'
    | 'shot'
    | 'cross'
    | 'hold'
    | 'rebound'
    | 'clearance'
    | 'parry'
    | 'deflection'
    | 'corner_setup'
    | 'corner'
    | 'free_kick'
    | 'throw_in'
    | 'throw_in_setup'
    | 'goal_kick'
    | 'goal_kick_setup'
    | 'foul'
    | 'offside'
    | 'kickoff'
    | 'center_reset'
  label: string
  team_id: number
  from_id: string | null
  to_id: string | null
  distance: number
  to_team_id?: number
  duration?: number
  keeper_id?: string | null
}
export type Penalty = {
  stage: 'intro' | 'setup' | 'result'
  shootout: boolean
  team_id: number
  taker_id: string | null
  taker_name: string
  keeper_name: string
  converted: boolean | null
  outcome?: 'goal' | 'save' | 'wide'
  shot_lane?: number
  shot_height?: 'high' | 'mid' | 'low'
  keeper_lane?: number
}
export type Tracking = {
  ball: { x: number; y: number }
  path: { x: number; y: number }[]
  possession_team_id: number
  carrier_id: string | null
  phase: string
  event_type: string
  attack_direction: number
  actions?: BallAction[]
  player_paths?: Record<string, { x: number; y: number }[]>
  reset?: boolean
  restart?: { kind: string; team_id: number; taker_id: string | null } | null
  penalty?: Penalty
}
export type TrackingFrame = {
  minute: number
  fields: FieldPlayer[][]
  tracking: Tracking
  step_seconds?: number
  playback_seconds?: number
  score?: number[]
  stats?: Record<string, number>[]
  shootout?: number[]
  tactics?: NonNullable<Match['frame']>['tactics']
}
export type Match = MatchSummary & {
  step_seconds?: number
  frame_progress?: number
  regular_duration?: number
  aggregate?: number[] | null
  first_leg_score?: number[] | null
  competition: LeagueMeta
  stage_label: string
  player_ratings: PlayerRating[]
  home: Team
  away: Team
  events: MatchEvent[]
  tracking_frames?: TrackingFrame[]
  frame: {
    minute: number
    playback_seconds?: number
    score: number[]
    stats: Record<string, number>[]
    fields: FieldPlayer[][]
    shootout?: number[]
    tracking?: Tracking
    tactics?: {
      formation: string
      mentality: string
      attack_strategy: string
      defense_strategy: string
      manual_control?: boolean
    }[]
  } | null
}
