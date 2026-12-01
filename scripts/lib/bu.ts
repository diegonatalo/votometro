import { minutesOfDay, splitCsv, type BuSection } from "@/lib/overtime-cutoff";
import { toCount } from "./tse";

/** Recurso do catálogo CKAN dos dados abertos do TSE. */
export type CkanRes = { name: string; url: string; format: string };

/** Confere a resposta do `package_show` do CKAN e devolve os recursos; formato inesperado interrompe a ingestão. */
export function parseCkanPackage(json: unknown): CkanRes[] {
  const fail = (what: string): never => {
    throw new Error(`Formato inesperado no catálogo do TSE (CKAN): ${what}`);
  };
  if (typeof json !== "object" || json === null) return fail("a resposta não é um objeto JSON");
  const { success, result } = json as { success?: unknown; result?: unknown };
  if (success === false) return fail("success = false");
  const resources = (result as { resources?: unknown } | undefined)?.resources;
  if (!Array.isArray(resources)) return fail("result.resources ausente");
  return resources.map((r, i) => {
    const { name, url, format } = (r ?? {}) as Record<string, unknown>;
    if (typeof name !== "string" || typeof url !== "string") return fail(`recurso ${i} sem name ou url`);
    return { name, url, format: typeof format === "string" ? format : "" };
  });
}

/** Colunas do CSV do Boletim de Urna que a ingestão usa. */
export const BU_COLUMNS = [
  "DS_CARGO_PERGUNTA",
  "CD_MUNICIPIO",
  "NR_ZONA",
  "NR_SECAO",
  "DT_ABERTURA",
  "DT_ENCERRAMENTO",
  "QT_COMPARECIMENTO",
  "QT_VOTOS",
  "DS_TIPO_VOTAVEL",
  "NR_VOTAVEL",
] as const;

export type BuHeader = Record<(typeof BU_COLUMNS)[number], number>;

/** Lê o cabeçalho do CSV do BU; falta de coluna (renomeada ou removida pelo TSE) interrompe a ingestão. */
export function parseBuHeader(line: string): BuHeader {
  const index = new Map(splitCsv(line).map((h, i) => [h.replace(/"/g, "").trim(), i]));
  const missing = BU_COLUMNS.filter((c) => !index.has(c));
  if (missing.length > 0) throw new Error(`Formato inesperado no CSV do BU: faltam as colunas ${missing.join(", ")}`);
  return Object.fromEntries(BU_COLUMNS.map((c) => [c, index.get(c)!])) as BuHeader;
}

/** Soma uma linha do CSV do BU nas seções (só o cargo de Presidente). Contagens fora do formato interrompem a ingestão. */
export function addBuRow(secs: Map<string, BuSection>, header: BuHeader, line: string): void {
  if (!line.includes("Presidente")) return;
  const c = splitCsv(line);
  const g = (k: keyof BuHeader) => c[header[k]] ?? "";
  if (g("DS_CARGO_PERGUNTA") !== "Presidente") return;
  const key = `${g("CD_MUNICIPIO")}|${g("NR_ZONA")}|${g("NR_SECAO")}`;
  let s = secs.get(key);
  if (!s) {
    s = {
      mun: g("CD_MUNICIPIO"),
      opens: minutesOfDay(g("DT_ABERTURA")),
      closes: minutesOfDay(g("DT_ENCERRAMENTO")),
      turnout: toCount(g("QT_COMPARECIMENTO"), `QT_COMPARECIMENTO da seção ${key}`),
      lula: 0,
      flavio: 0,
      blank: 0,
      nullVotes: 0,
    };
    secs.set(key, s);
  }
  const votes = toCount(g("QT_VOTOS"), `QT_VOTOS da seção ${key}`);
  const tipo = g("DS_TIPO_VOTAVEL");
  const nr = g("NR_VOTAVEL");
  if (tipo === "Nominal") {
    if (nr === "13") s.lula += votes;
    else if (nr === "22") s.flavio += votes;
  } else if (tipo === "Branco") s.blank += votes;
  else if (tipo === "Nulo") s.nullVotes += votes;
}
