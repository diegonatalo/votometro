import type { OvertimeFile, OvertimeGroup } from "@/types";

/**
 * Regra do corte das 17h aplicada aos Boletins de Urna (BU) do TSE.
 *
 * O BU traz a hora local de abertura e de encerramento de cada urna, sem o fuso. O horário regular de
 * votação dura 9 horas (8h às 17h de Brasília), então o fim do horário de cada município é deduzido como
 * a hora cheia de abertura mais comum entre as suas seções (a moda) + 9h, na hora local da urna.
 */

/** Tolerância (min) após as 17h: o encerramento do BU costuma ocorrer minutos depois do horário, sem fila. */
export const CUTOFF_MIN = 15;
/** Duração do horário regular de votação, em horas (8h às 17h). */
export const VOTING_HOURS = 9;
/** Limiares (min) da distribuição de atrasos publicada em `thresholds`. */
export const THRESHOLDS = [1, 5, 15, 30, 60];

/** Seção lida do BU: horários em minutos do dia (hora local da urna), `NaN` quando o BU não traz o horário. */
export type BuSection = {
  mun: string;
  opens: number;
  closes: number;
  turnout: number;
  lula: number;
  flavio: number;
  blank: number;
  nullVotes: number;
};

/** Divide uma linha do CSV do TSE (`;`, aspas com `""` escapado). */
export function splitCsv(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q;
    } else if (ch === ";" && !q) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}

/** "2026-10-04 15:01:05" → minutos do dia (hora local da urna); `NaN` quando vazio ou curto demais. */
export function minutesOfDay(s: string | undefined): number {
  if (!s || s.length < 16) return NaN;
  return Number(s.slice(11, 13)) * 60 + Number(s.slice(14, 16)) + Number(s.slice(17, 19) || 0) / 60;
}

/**
 * Hora cheia de abertura mais comum de cada município. Seções sem horário de abertura não entram.
 * Em empate, fica a hora que apareceu primeiro na ordem das seções.
 */
export function modeOpeningHours(secs: readonly BuSection[]): Map<string, number> {
  const count = new Map<string, Map<number, number>>();
  for (const s of secs) {
    if (Number.isNaN(s.opens)) continue;
    const h = Math.floor(s.opens / 60);
    const m = count.get(s.mun) ?? new Map<number, number>();
    m.set(h, (m.get(h) ?? 0) + 1);
    count.set(s.mun, m);
  }
  const out = new Map<string, number>();
  // sort é estável: em empate, a primeira hora inserida no Map continua na frente.
  for (const [mun, m] of count) out.set(mun, [...m.entries()].sort((a, b) => b[1] - a[1])[0]![0]);
  return out;
}

/**
 * Minutos entre o encerramento da seção e o fim do horário regular do município
 * (hora de abertura padrão + 9h). `null` quando não há como saber: município sem abertura conhecida
 * ou seção sem horário de encerramento.
 */
export function closingDelay(closes: number, openingHour: number | undefined): number | null {
  if (openingHour === undefined || Number.isNaN(closes)) return null;
  return closes - (openingHour + VOTING_HOURS) * 60;
}

/** A seção fechou depois do horário quando o atraso passa da tolerância (`CUTOFF_MIN`). */
export const isAfterCutoff = (delay: number): boolean => delay > CUTOFF_MIN;

export const emptyOvertimeGroup = (): OvertimeGroup => ({ sections: 0, lula: 0, flavio: 0, blank: 0, nullVotes: 0, turnout: 0 });

export type OvertimeTotals = Required<Pick<OvertimeFile, "total" | "thresholds" | "byState" | "byMunicipality">>;

export const emptyOvertimeTotals = (): OvertimeTotals => ({
  total: { after: emptyOvertimeGroup(), upTo: emptyOvertimeGroup(), noTime: 0 },
  thresholds: THRESHOLDS.map((minutes) => ({ minutes, sections: 0 })),
  byState: {},
  byMunicipality: {},
});

/**
 * Soma as seções de uma UF em `acc`: total, por UF, distribuição de atrasos e, para as seções depois do
 * corte, por município (`ibgeOf` devolve o código IBGE a partir do código TSE do município).
 */
export function addOvertimeSections(
  acc: OvertimeTotals,
  uf: string,
  secs: readonly BuSection[],
  ibgeOf: (mun: string) => string | undefined,
): void {
  const opening = modeOpeningHours(secs);
  const g = (acc.byState[uf] ??= { after: emptyOvertimeGroup(), upTo: emptyOvertimeGroup() });
  for (const s of secs) {
    const delay = closingDelay(s.closes, opening.get(s.mun));
    if (delay === null) { acc.total.noTime++; continue; }
    for (const l of acc.thresholds) if (delay > l.minutes) l.sections++;
    const grp = isAfterCutoff(delay) ? "after" : "upTo";
    for (const dst of [acc.total[grp], g[grp]]) {
      dst.sections++; dst.lula += s.lula; dst.flavio += s.flavio; dst.blank += s.blank; dst.nullVotes += s.nullVotes; dst.turnout += s.turnout;
    }
    if (grp === "after") {
      const ibge = ibgeOf(s.mun);
      if (ibge) {
        const m = (acc.byMunicipality[ibge] ??= [0, 0, 0, 0]);
        m[0]++; m[1] += s.lula; m[2] += s.flavio; m[3] += s.turnout;
      }
    }
  }
}
