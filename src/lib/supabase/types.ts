import type { GroupStageConfig, Group } from "../formats/groupStage/types";
import type { SwissConfig } from "../formats/swiss/types";
import type { FixedDoublesConfig, RoundRobinConfig } from "../formats/roundRobin/types";
import type { GameSelectionConfig, RoundGameSelectionMethod } from "../games/selection";

export type FormatType =
  | "round_robin_doubles"
  | "fixed_doubles"
  | "round_robin"
  | "single_elimination"
  | "double_elimination"
  | "group_stage"
  | "swiss";
export type TournamentStatus = "draft" | "in_progress" | "completed";
export type MatchState = "pending" | "in_progress" | "done" | "cancelled";
export type StageStatus = "pending" | "in_progress" | "completed";

export interface RoundRobinDoublesConfig {
  pointsPerWin: number;
  vetoesPerPlayer: number;
  pointsDraw?: number;
  pointsLoss?: number;
  pointsWo?: number;
  allowDraw?: boolean;
  maxPartners?: number | null;
  blockedPartnerships?: [string, string][];
  minimumRestRounds?: number;
  maxConsecutiveMatches?: number;
  oneVsOneTiebreak?: boolean;
  tiebreakers?: import("../formats/roundRobinDoubles/standings").DoublesTiebreak[];
  adjustments?: import("../formats/adjustments").StandingAdjustment[];
  timeLimitMinutes?: number;
  woWinnerScore?: number;
  woLoserScore?: number;
  gameSelection?: GameSelectionConfig;
}

export interface EliminationConfig {
  allowGrandFinalReset?: boolean;
  distribution?: "random" | "manual" | "seeded" | "ranking" | "best_vs_worst" | "pots";
  bestOf?: number;
  finalBestOf?: number;
  semifinalBestOf?: number;
  thirdPlace?: "match" | "previous_campaign" | "shared" | "none";
  byeAssignment?: "best_ranked" | "random" | "manual";
  manualOrder?: string[];
  pots?: string[][];
  byePlayerIds?: string[];
  directEntryCount?: number;
  directEntryIds?: string[];
  allowDraw?: false;
  timeLimitMinutes?: number;
  woWinnerScore?: number;
  woLoserScore?: number;
  gameSelection?: GameSelectionConfig;
}

export type FormatConfig =
  | RoundRobinDoublesConfig
  | FixedDoublesConfig
  | RoundRobinConfig
  | EliminationConfig
  | GroupStageConfig
  | SwissConfig
  | Record<string, never>;

/** Estado gerado de uma fase (composição dos grupos), separado da config. */
export interface StageGeneratedData {
  groups?: Group[];
}

/** Pódio congelado na finalização. Guarda nomes, não ids. */
export interface PodiumData {
  champion: string | null;
  runnerUp: string | null;
  third: string | null;
  exceptional: boolean;
  reason: string | null;
}

export interface TournamentRow {
  id: string;
  name: string;
  format_type: FormatType;
  format_config: FormatConfig;
  status: TournamentStatus;
  created_by: string | null;
  completed_at: string | null;
  podium: PodiumData | null;
  created_at: string;
}

export interface StageRow {
  id: string;
  tournament_id: string;
  position: number;
  name: string;
  format_type: FormatType;
  format_config: FormatConfig;
  status: StageStatus;
  advance_count: number | null;
  generated_data: StageGeneratedData | null;
  created_at: string;
}

/** Cadastro global de jogadores, reutilizável entre torneios. */
export interface PersonRow {
  id: string;
  name: string;
  nickname: string | null;
  is_active: boolean;
  /**
   * Caminho da foto dentro do bucket `avatars` ("<person_id>/<hash>.webp"),
   * nunca uma URL. A URL é montada por `urlPublicaDoAvatar` a partir do
   * endereço do nosso Supabase — ver o porquê em 0024_person_avatars.sql.
   */
  avatar_path: string | null;
  created_at: string;
  updated_at: string;
}

/** Cadastro global de jogos, reutilizável entre torneios. */
export interface GameRow {
  id: string;
  name: string;
  category: string | null;
  platform: string | null;
  is_active: boolean;
  min_participants: number;
  max_participants: number | null;
  supported_modes: string[];
  rules: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/** Jogador inscrito num torneio (é este id que as partidas referenciam). */
export interface PlayerRow {
  id: string;
  tournament_id: string;
  person_id: string | null;
  name: string;
  seed: number | null;
  created_at: string;
}

/** Jogo selecionado para um torneio (é este id que matches.game_id referencia). */
export interface GamePoolRow {
  id: string;
  tournament_id: string;
  game_ref_id: string | null;
  name: string;
  category: string | null;
  mode_config: Record<string, unknown>;
}

/** Placar detalhado de uma partida: 4 x 2. */
export interface ScoreData {
  home: number;
  away: number;
  display: string;
}

export interface ScoreDetail {
  label: string;
  home: number;
  away: number;
  winner?: "home" | "away" | null;
  participantHome?: string;
  participantAway?: string;
  tiebreakRepresentative?: boolean;
  gameId?: string;
  gameSelectionMethod?: RoundGameSelectionMethod;
  gameChosenBy?: string | null;
  gameVetoes?: { participantId: string; gameId: string }[];
}

export interface MatchRow {
  id: string;
  tournament_id: string;
  stage_id: string;
  external_id: string;
  round: number;
  position: number;
  participants: Record<string, unknown>;
  game_id: string | null;
  winner: string | null;
  score: string | null;
  score_data: ScoreData | null;
  state: MatchState;
  format_data: Record<string, unknown>;
  result_type?: "regular" | "empate" | "wo" | "cancelado";
  score_details?: ScoreDetail[];
  notes?: string | null;
  result_version?: number;
  confirmed_at?: string | null;
  scheduled_at?: string | null;
  schedule_status?: "nao_agendada" | "agendada" | "reagendada" | "adiada" | "antecipada";
  schedule_notes?: string | null;
  updated_at?: string;
  created_at: string;
}

export interface TeamRow {
  id: string;
  tournament_id: string;
  stage_id: string;
  name: string;
  seed: number | null;
  created_at: string;
  updated_at: string;
}

export interface TeamMemberRow {
  id: string;
  team_id: string;
  player_id: string;
  role: "titular" | "reserva";
  created_at: string;
}

export interface TournamentReserveRow {
  id: string;
  tournament_id: string;
  person_id: string | null;
  name_snapshot: string;
  notes: string | null;
  created_at: string;
}

export interface AuditEventRow {
  id: number;
  tournament_id: string | null;
  entity_type: string;
  entity_id: string | null;
  action: string;
  actor: string;
  before_data: unknown;
  after_data: unknown;
  justification: string | null;
  created_at: string;
}

export interface StandingAdjustmentRow {
  id: string;
  tournament_id: string;
  stage_id: string;
  participant_id: string;
  points: number;
  reason: string;
  created_at: string;
}
