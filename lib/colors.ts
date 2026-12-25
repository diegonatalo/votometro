export type ThemeName = "light" | "dark";
export type Leader = "lula" | "flavio";

/**
 * Escala do mapa em faixas: cor pelo candidato à frente, intensidade pelo percentual
 * dos votos válidos do mais votado. Limites inferiores de cada faixa, em %.
 */
export const BIN_EDGES = [50, 55, 60, 70] as const;

/** Rótulos das faixas, da mais fraca à mais forte. */
export const BIN_LABELS = ["50–55%", "55–60%", "60–70%", "70% ou mais"] as const;

/** Toda faixa tem 3:1 ou mais contra o cartão do mapa, e as vizinhas se distinguem também com daltonismo. */
const BINS: Record<ThemeName, Record<Leader, readonly [string, string, string, string]>> = {
  light: {
    lula: ["#e0745f", "#ce4b35", "#ae2b16", "#7d1605"],
    flavio: ["#7791d8", "#5173cb", "#3457b2", "#19398a"],
  },
  dark: {
    lula: ["#a44d39", "#d2573f", "#f4765d", "#fea997"],
    flavio: ["#4664ad", "#537bd8", "#749aed", "#a3bffa"],
  },
};

/** Cor de área sem votos válidos. */
export const NEUTRAL_FILL: Record<ThemeName, string> = { light: "#dcd9d1", dark: "#2a2e37" };

/** Cor de empate (mesmo número de votos): cinza neutro, diferente de "sem votos" e das faixas dos candidatos. */
export const TIE_FILL: Record<ThemeName, string> = { light: "#908e86", dark: "#6f727a" };

/** Votos iguais dão exatamente 50% (x / 2x é exato em ponto flutuante). */
const isTie = (pctLula: number): boolean => pctLula === 50;

/** Índice da faixa (0–3) para o percentual do mais votado (50–100). */
export function binIndex(leaderPct: number): 0 | 1 | 2 | 3 {
  if (leaderPct >= BIN_EDGES[3]) return 3;
  if (leaderPct >= BIN_EDGES[2]) return 2;
  if (leaderPct >= BIN_EDGES[1]) return 1;
  return 0;
}

/** Cor para o percentual de Lula (0–100) entre os votos válidos. Empate (50%) recebe a cor neutra `TIE_FILL`. */
export function colorForPctLula(pctLula: number, theme: ThemeName): string {
  if (isTie(pctLula)) return TIE_FILL[theme];
  const leader: Leader = pctLula >= 50 ? "lula" : "flavio";
  return BINS[theme][leader][binIndex(Math.max(pctLula, 100 - pctLula))];
}

/** Faixas da legenda: de Lula forte (esquerda) a Flávio forte (direita). */
export function legendBins(theme: ThemeName): { leader: Leader; label: string; color: string }[] {
  const lula = [3, 2, 1, 0].map((i) => ({ leader: "lula" as const, label: BIN_LABELS[i], color: BINS[theme].lula[i] }));
  const flavio = [0, 1, 2, 3].map((i) => ({ leader: "flavio" as const, label: BIN_LABELS[i], color: BINS[theme].flavio[i] }));
  return [...lula, ...flavio];
}

/** Mesma faixa de `colorForPctLula`, como variável CSS (`var(--l3)`), para desenhos que seguem o tema sem JavaScript. */
export function cssVarForPctLula(pctLula: number): string {
  if (isTie(pctLula)) return "var(--tie)";
  const leader = pctLula >= 50 ? "l" : "f";
  return `var(--${leader}${binIndex(Math.max(pctLula, 100 - pctLula)) + 1})`;
}
