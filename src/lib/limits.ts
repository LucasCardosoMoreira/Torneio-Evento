/**
 * Limites de tamanho dos campos.
 *
 * ESTES VALORES ESPELHAM OS CHECK DO BANCO (0007_field_limits.sql). Mudar aqui
 * sem mudar lá só faz o insert falhar com erro do Postgres.
 *
 * O maxlength no <input> é conforto para quem digita; a proteção de verdade é
 * o CHECK, porque o app é aberto e a API REST pode ser chamada direto.
 */
export const LIMITS = {
  tournamentName: 80,
  stageName: 60,
  playerName: 60,
  nickname: 30,
  gameName: 80,
  category: 30,
  platform: 30,
  score: 999,
  groupCount: 26,
  swissRounds: 20,
  advanceCount: 512,
} as const;

/** Limite operacional do endpoint que persiste uma fase gerada. */
export const MAX_GENERATED_MATCHES_PER_STAGE = 20_000;
