export interface StandingAdjustment {
  participantId: string;
  points: number;
  reason?: string | null;
}

export function applyStandingAdjustments<T extends { points: number }>(
  rows: Map<string, T>,
  adjustments: StandingAdjustment[] | undefined
) {
  for (const adjustment of adjustments ?? []) {
    const row = rows.get(adjustment.participantId);
    if (row && Number.isFinite(adjustment.points)) row.points += adjustment.points;
  }
}
