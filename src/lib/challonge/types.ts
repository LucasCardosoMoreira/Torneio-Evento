import type { FormatConfig, FormatType } from "../supabase/types";

export const CHALLONGE_API_BASE_URL = "https://api.challonge.com/v2.1";

export type ChallongeAuthorizationType = "v1" | "v2";

export type ChallongeTournamentType =
  | "single elimination"
  | "double elimination"
  | "round robin"
  | "swiss";

export interface ChallongeStageInput {
  formatType: FormatType;
  formatConfig: FormatConfig;
}

export interface ChallongeTournamentPlanInput {
  name: string;
  participantCount: number;
  stages: ChallongeStageInput[];
  gameName?: string | null;
  private?: boolean;
}

export interface ChallongeRoundRobinOptions {
  iterations: number;
  pts_for_game_win: number;
  pts_for_game_tie: number;
  pts_for_match_win: number;
  pts_for_match_tie: number;
}

export interface ChallongeSwissOptions {
  rounds: number;
  pts_for_game_win: number;
  pts_for_game_tie: number;
  pts_for_match_win: number;
  pts_for_match_tie: number;
}

export interface ChallongeGroupStageOptions {
  stage_type: "round robin";
  group_size: number;
  participant_count_to_advance_per_group: number;
  rr_iterations: number;
  rr_pts_for_game_win: number;
  rr_pts_for_game_tie: number;
  rr_pts_for_match_win: number;
  rr_pts_for_match_tie: number;
  split_participants: boolean;
}

export interface ChallongeTournamentAttributes {
  name: string;
  tournament_type: ChallongeTournamentType;
  private: boolean;
  game_name?: string;
  description: string;
  round_robin_options?: ChallongeRoundRobinOptions;
  swiss_options?: ChallongeSwissOptions;
  group_stage_enabled?: boolean;
  group_stage_options?: ChallongeGroupStageOptions;
}

export interface ChallongeTournamentDocument {
  data: {
    type: "tournament";
    attributes: ChallongeTournamentAttributes;
  };
}

export interface ChallongeParticipantSource {
  eventPlayerId: string;
  name: string;
  seed: number | null;
}

export interface ChallongeParticipantsDocument {
  data: {
    type: "Participants";
    attributes: {
      participants: Array<{ name: string }>;
    };
  };
}

export interface ChallongeMatchResultInput {
  homeParticipantId: string;
  awayParticipantId: string;
  homeScore: number;
  awayScore: number;
  winnerParticipantId: string | null;
}

export interface ChallongeMatchResultDocument {
  data: {
    type: "Match";
    attributes: {
      match: Array<{
        participant_id: string;
        score_set: string;
        advancing?: true;
      }>;
    };
  };
}

export type ChallongePlanResult =
  | {
      ok: true;
      document: ChallongeTournamentDocument;
      limitations: string[];
    }
  | {
      ok: false;
      reasons: string[];
    };

export interface ChallongeJsonApiResource<TAttributes = Record<string, unknown>> {
  id: string;
  type: string;
  attributes: TAttributes;
}

export interface ChallongeJsonApiResponse<TAttributes = Record<string, unknown>> {
  data: ChallongeJsonApiResource<TAttributes>;
}

export interface ChallongeJsonApiCollection<TAttributes = Record<string, unknown>> {
  data: Array<ChallongeJsonApiResource<TAttributes>>;
}

export type ChallongeTournamentState =
  | "start_group_stage"
  | "finalize_group_stage"
  | "start"
  | "finalize"
  | "reset";

