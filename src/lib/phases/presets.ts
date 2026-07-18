import type { FormatType } from "../supabase/types";

/**
 * Modelos prontos de torneio.
 *
 * O construtor de fases permite quase tudo, e isso tem um custo: quem só quer
 * rodar um torneio entre amigos precisava tomar dezenas de decisões antes de
 * ver a primeira partida. Cada modelo aqui é uma resposta pronta para um
 * formato de evento comum — o organizador escolhe um, ajusta o nome e gera.
 * Quem precisa de algo fora do padrão continua montando fase por fase.
 */
export interface PresetPhase {
  name: string;
  formatType: FormatType;
  /** Quantos avançam da fase anterior para esta (a 1ª fase ignora). */
  advanceCount?: number;
  groupCount?: number;
  qualifyPerGroup?: number;
  swissRounds?: number;
}

export interface TournamentPreset {
  id: string;
  nome: string;
  descricao: string;
  /** Para quem este modelo serve, em uma frase. */
  indicado: string;
  fases: PresetPhase[];
}

export const TOURNAMENT_PRESETS: TournamentPreset[] = [
  {
    id: "mata_mata",
    nome: "Mata-mata direto",
    descricao: "Uma fase só: perdeu, está fora. O mais rápido de todos.",
    indicado: "Pouco tempo, qualquer número de jogadores",
    fases: [{ name: "Mata-mata", formatType: "single_elimination" }],
  },
  {
    id: "pontos_corridos",
    nome: "Todos contra todos",
    descricao: "Cada jogador enfrenta todos os outros. Vence quem somar mais pontos.",
    indicado: "Grupos pequenos que querem jogar bastante",
    fases: [{ name: "Pontos corridos", formatType: "round_robin" }],
  },
  {
    id: "pontos_e_final",
    nome: "Pontos corridos + mata-mata",
    descricao: "Todos jogam entre si; os 4 melhores decidem no mata-mata.",
    indicado: "O formato mais comum de campeonato",
    fases: [
      { name: "Fase de pontos corridos", formatType: "round_robin" },
      { name: "Mata-mata final", formatType: "single_elimination", advanceCount: 4 },
    ],
  },
  {
    id: "duplas_rotativas",
    nome: "Duplas rotativas + mata-mata",
    descricao:
      "Cada um joga em dupla com todo mundo uma vez, pontuação individual, e os melhores vão para o mata-mata.",
    indicado: "Multigames entre amigos (o formato do Torneio Multigames)",
    fases: [
      { name: "Duplas rotativas", formatType: "round_robin_doubles" },
      { name: "Mata-mata final", formatType: "single_elimination", advanceCount: 4 },
    ],
  },
  {
    id: "grupos_e_mata_mata",
    nome: "Grupos + mata-mata",
    descricao: "Fase de grupos e, depois, os dois melhores de cada grupo no mata-mata.",
    indicado: "Muitos jogadores (estilo Copa)",
    fases: [
      { name: "Fase de grupos", formatType: "group_stage", groupCount: 2, qualifyPerGroup: 2 },
      { name: "Mata-mata final", formatType: "single_elimination", advanceCount: 4 },
    ],
  },
  {
    id: "suico_e_final",
    nome: "Sistema suíço + final",
    descricao:
      "Rodadas pareando quem tem pontuação parecida, sem eliminar ninguém, e final entre os melhores.",
    indicado: "Muitos jogadores com pouco tempo (estilo torneio de luta)",
    fases: [
      { name: "Sistema suíço", formatType: "swiss", swissRounds: 4 },
      { name: "Mata-mata final", formatType: "single_elimination", advanceCount: 4 },
    ],
  },
  {
    id: "evo",
    nome: "Mata-mata duplo (estilo Evo)",
    descricao: "Só sai quem perder duas vezes: há uma chave de repescagem.",
    indicado: "Torneios de luta",
    fases: [{ name: "Mata-mata duplo", formatType: "double_elimination" }],
  },
];
