const nf = new Intl.NumberFormat("pt-BR");
export const fmtInt = (n: number): string => nf.format(Math.round(n));

/** Contagem de votos com a palavra no número certo: `1 voto`, `2.366 votos`. */
export const fmtVotes = (n: number): string => `${fmtInt(n)} ${Math.round(n) === 1 ? "voto" : "votos"}`;

export function fmtPct(n: number, digits = 2): string {
  return `${n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })}%`;
}

/** Diferença entre dois percentuais, em pontos percentuais: `1,70 p.p.`. */
export function fmtPp(n: number, digits = 2): string {
  return `${n.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits })} p.p.`;
}

export function fmtCompact(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mi`;
  if (n >= 1e3) return `${(n / 1e3).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mil`;
  return fmtInt(n);
}

/**
 * Texto para comparar em buscas: sem acento, caixa nem pontuação. O apóstrofo some e o hífen vira espaço,
 * para "Santa Bárbara D'Oeste" casar com "doeste" e "d oeste", e "Ji-Paraná" com "ji parana".
 */
export function normalize(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f'’‘ʼ`´]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\bd (?=[aeiou])/g, "d");
}
