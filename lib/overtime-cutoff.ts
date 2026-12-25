import type { OvertimeFile, OvertimeGroup } from "@/types";

/**
 * Regra do corte das 17h aplicada aos Boletins de Urna (BU) do TSE.
 *
 * O BU traz a hora local de abertura e de encerramento de cada urna, sem o fuso. O horário regular de
 * votação dura 9 horas (8h às 17h de Brasília), então o fim do horário de cada município é deduzido como
 * a hora cheia de abertura mais comum entre as suas seções (a moda) + 9h, na hora local da urna.
 */

/** Tolerância (min) após as 17h: o encerramento costuma ser registrado no BU alguns minutos depois do horário. */
export const CUTOFF_MIN = 15;
/** Duração do horário regular de votação, em horas (8h às 17h). */
export const VOTING_HOURS = 9;
/** Limiares (min) da distribuição de atrasos publicada em `thresholds`. */
export const THRESHOLDS = [1, 5, 15, 30, 60];

/**
 * Seção lida do BU: horários em minutos desde a 0h do dia da abertura (hora local da urna), `NaN` quando o BU
 * não traz o horário. Um encerramento depois da meia-noite passa de 1.440.
 */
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

const DAY_MIN = 24 * 60;

/** Dia do calendário (em dias corridos) de "2026-10-25 …" ou "25/10/2026 …"; `NaN` sem uma data nesses formatos. */
function dayNumber(s: string | undefined): number {
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s ?? "");
  const br = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(s ?? "");
  const [y, m, d] = iso ? iso.slice(1).map(Number) : br ? br.slice(1).map(Number).reverse() : [];
  return y === undefined || m === undefined || d === undefined ? NaN : Date.UTC(y, m - 1, d) / (DAY_MIN * 60_000);
}

/**
 * Minutos do encerramento contados da 0h do dia da abertura: 00:20 do dia seguinte são 1.460, não 20. Sem a data
 * da abertura, ou com um encerramento datado de antes dela, não há virada de dia a contar: vale só a hora.
 */
export function closingMinutes(opens: string | undefined, closes: string | undefined): number {
  const days = dayNumber(closes) - dayNumber(opens);
  return minutesOfDay(closes) + (days > 0 ? days * DAY_MIN : 0);
}

/** A seção encerrou depois da meia-noite do dia em que abriu. */
export const closesNextDay = (closes: number): boolean => closes >= DAY_MIN;

/** A hora com mais seções. `sort` é estável: em empate, a primeira hora inserida no Map continua na frente. */
const modeOf = (count: Map<number, number>): number => [...count.entries()].sort((a, b) => b[1] - a[1])[0]![0];

/** Conta as seções por hora cheia de abertura, agrupadas por `keyOf`. Seções sem horário de abertura não entram. */
function countOpeningHours(secs: readonly BuSection[], keyOf: (s: BuSection) => string): Map<string, Map<number, number>> {
  const count = new Map<string, Map<number, number>>();
  for (const s of secs) {
    if (Number.isNaN(s.opens)) continue;
    const h = Math.floor(s.opens / 60);
    const key = keyOf(s);
    const m = count.get(key) ?? new Map<number, number>();
    m.set(h, (m.get(h) ?? 0) + 1);
    count.set(key, m);
  }
  return count;
}

/**
 * Hora cheia de abertura mais comum de cada município. Seções sem horário de abertura não entram.
 * Em empate, fica a hora que apareceu primeiro na ordem das seções.
 */
export function modeOpeningHours(secs: readonly BuSection[]): Map<string, number> {
  const out = new Map<string, number>();
  for (const [mun, m] of countOpeningHours(secs, (s) => s.mun)) out.set(mun, modeOf(m));
  return out;
}

/**
 * Hora cheia de abertura mais comum entre todas as seções da UF (mesmo critério de empate), ou `undefined`
 * se nenhuma seção tem horário. Serve só de comparação: não é um horário oficial e não muda o corte de nenhum município.
 */
export function stateOpeningHour(secs: readonly BuSection[]): number | undefined {
  const m = countOpeningHours(secs, () => "").get("");
  return m ? modeOf(m) : undefined;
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

export type OvertimeTotals = Required<Pick<OvertimeFile, "total" | "thresholds" | "byState" | "byMunicipality" | "openingHours">>;

export const emptyOvertimeTotals = (): OvertimeTotals => ({
  total: { after: emptyOvertimeGroup(), upTo: emptyOvertimeGroup(), noTime: 0 },
  thresholds: THRESHOLDS.map((minutes) => ({ minutes, sections: 0 })),
  byState: {},
  byMunicipality: {},
  openingHours: { byState: {}, divergent: {} },
});

/**
 * Soma as seções de uma UF em `acc`: total, por UF, distribuição de atrasos e, para as seções depois do
 * corte, por município (`ibgeOf` devolve o código IBGE a partir do código TSE do município). Registra também
 * a hora de abertura mais comum da UF e os municípios em que a hora mais comum é outra (`openingHours`),
 * para que essa divergência apareça na validação e no painel.
 */
export function addOvertimeSections(
  acc: OvertimeTotals,
  uf: string,
  secs: readonly BuSection[],
  ibgeOf: (mun: string) => string | undefined,
): void {
  const opening = modeOpeningHours(secs);
  const stateHour = stateOpeningHour(secs);
  if (stateHour !== undefined) {
    acc.openingHours.byState[uf] = stateHour;
    for (const [mun, hour] of opening) {
      const ibge = hour !== stateHour ? ibgeOf(mun) : undefined;
      if (ibge) acc.openingHours.divergent[ibge] = hour;
    }
  }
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
