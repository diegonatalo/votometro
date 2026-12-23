import { fmtInt } from "@/lib/format";
import type { OvertimeFile, OvertimeGroup } from "@/types";

export type OvertimeCandidate = {
  id: "lula" | "flavio";
  /** Votos do candidato nas seções que fecharam depois do horário. */
  votes: number;
  /** Fatia dos votos válidos dessas seções. */
  validShare: number;
  /** Quanto esses votos representam de todos os votos do candidato (mesmo recorte, sem o exterior). */
  ofCandidateTotal: number;
};

export type OvertimeSummary = {
  /** Todos os votos registrados nessas seções (comparecimento: válidos, brancos e nulos). */
  votes: number;
  /** Fatia de todos os votos do recorte. */
  ofAllVotes: number;
  sections: number;
  ofAllSections: number;
  blankNull: number;
  candidates: OvertimeCandidate[];
};

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/**
 * Resumo das seções que fecharam depois do horário (`after`) contra o total do recorte
 * (`after` + `upTo`, os boletins dos estados, sem o exterior). Candidatos do mais votado ao menos votado.
 */
export function overtimeSummary(after: OvertimeGroup, upTo: OvertimeGroup): OvertimeSummary {
  const valid = after.lula + after.flavio;
  const candidates = (["lula", "flavio"] as const)
    .map((id) => ({
      id,
      votes: after[id],
      validShare: pct(after[id], valid),
      ofCandidateTotal: pct(after[id], after[id] + upTo[id]),
    }))
    .sort((a, b) => b.votes - a.votes);
  return {
    votes: after.turnout,
    ofAllVotes: pct(after.turnout, after.turnout + upTo.turnout),
    sections: after.sections,
    ofAllSections: pct(after.sections, after.sections + upTo.sections),
    blankNull: after.blank + after.nullVotes,
    candidates,
  };
}

/**
 * Quantas das seções do painel fecharam mais de uma hora depois do horário regular, e que os boletins não
 * dizem o motivo. Sem o limiar de 60 minutos no arquivo, fica só a segunda parte.
 */
export function overtimeClosingNote(data: Pick<OvertimeFile, "total" | "thresholds">): string {
  const reason = "Os boletins não dizem o motivo.";
  const total = data.total?.after.sections;
  const late = data.thresholds?.find((t) => t.minutes === 60)?.sections;
  if (!total || late === undefined) return reason;
  return `Dessas ${fmtInt(total)} seções, ${fmtInt(late)} ${late === 1 ? "fechou" : "fecharam"} mais de uma hora depois do horário regular. ${reason}`;
}

/**
 * Texto do painel sem dados. Só afirma que o TSE "ainda não publicou" quando a ingestão registrou isso
 * (`unavailableKind: "not-published"`); qualquer outro caso diz apenas que os dados não foram obtidos.
 */
export const unavailableCopy = (data: Pick<OvertimeFile, "status" | "unavailableKind">) =>
  data.status === "unavailable" && data.unavailableKind === "not-published"
    ? {
        eyebrow: "Aguardando o TSE",
        title: "Dados ainda não disponíveis",
        text: "O TSE ainda não publicou os Boletins de Urna do 2º turno, único arquivo com a hora de encerramento das seções. Nenhum número foi estimado; a seção se preenche quando os arquivos saírem.",
      }
    : {
        eyebrow: "Dados indisponíveis",
        title: "Não foi possível obter os dados",
        text: "Não conseguimos obter os Boletins de Urna do 2º turno, único arquivo com a hora de encerramento das seções. Nenhum número foi estimado.",
      };

/** Município cuja hora de abertura mais comum (nos BUs) difere da mais comum no estado. */
export type OpeningDivergence = {
  ibge: string;
  /** Hora cheia local mais comum de abertura no município. */
  hour: number;
  /** Hora cheia local mais comum de abertura no estado. */
  stateHour: number;
  /** Seções do município que fecharam depois do horário. */
  sectionsAfter: number;
};

/**
 * Municípios com hora de abertura mais comum diferente da do estado, das que mais pesam no painel (seções
 * depois do horário) para as que menos pesam. Vazio quando o arquivo não tem o registro (`openingHours`).
 */
export function openingDivergences(
  data: Pick<OvertimeFile, "openingHours" | "byMunicipality">,
  ufOf: (ibge: string) => string | undefined,
): OpeningDivergence[] {
  const opening = data.openingHours;
  if (!opening) return [];
  const out: OpeningDivergence[] = [];
  for (const [ibge, hour] of Object.entries(opening.divergent)) {
    const uf = ufOf(ibge);
    const stateHour = uf === undefined ? undefined : opening.byState[uf];
    if (stateHour === undefined || stateHour === hour) continue;
    out.push({ ibge, hour, stateHour, sectionsAfter: data.byMunicipality?.[ibge]?.[0] ?? 0 });
  }
  return out.sort((a, b) => b.sectionsAfter - a.sectionsAfter || a.ibge.localeCompare(b.ibge));
}

/** Aviso curto ao lado do município: a hora que o BU registra, sem afirmar qual seria a oficial. */
export const openingDivergenceLabel = (d: Pick<OpeningDivergence, "hour" | "stateHour">) =>
  `urnas abriram às ${d.hour}h locais (no estado, ${d.stateHour}h)`;

/** Texto do aviso do painel quando há municípios com hora de abertura diferente da do estado; `null` se não há. */
export function openingDivergenceNote(count: number): string | null {
  if (count === 0) return null;
  const where = count === 1 ? "Em 1 município" : `Em ${count.toLocaleString("pt-BR")} municípios`;
  return `${where}, a hora mais comum de abertura das urnas é diferente da mais comum no estado. Nesses casos, o fim do horário regular foi calculado a partir da hora do próprio município, mais nove horas. Isso costuma indicar outro fuso horário, mas pode vir também do relógio das urnas: o site compara só o que os boletins registram, sem uma tabela oficial de horários.`;
}
