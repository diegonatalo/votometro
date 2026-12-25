import path from "node:path";
import { BU_PUBLISHED } from "@/lib/meta";
import { closingMinutes, minutesOfDay, splitCsv, type BuSection } from "@/lib/overtime-cutoff";
import type { OvertimeFile } from "@/types";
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

/** Endereço de download aceito do catálogo: só `https:` num host do TSE (`tse.jus.br` ou um subdomínio). */
export function isTseDownloadUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.protocol === "https:" && (u.hostname === "tse.jus.br" || u.hostname.endsWith(".tse.jus.br"));
  } catch {
    return false;
  }
}

/**
 * Filtra no catálogo os zips de Boletim de Urna do turno (sem os arquivos de hash), opcionalmente de uma UF.
 * Um BU com endereço fora do TSE ou sem `https` interrompe a ingestão: o catálogo não decide de onde baixar.
 */
export function pickBuResources(resources: CkanRes[], round: number, uf?: string): CkanRes[] {
  const label = round === 2 ? /Segundo turno/i : /Primeiro turno/i;
  const files = resources.filter((r) => /Boletim de Urna/i.test(r.name) && label.test(r.name) && !/Hash/i.test(r.name));
  const picked = uf ? files.filter((f) => f.name.startsWith(`${uf.toUpperCase()} -`)) : files;
  const bad = picked.find((f) => !isTseDownloadUrl(f.url));
  if (bad) throw new Error(`Endereço inesperado no catálogo do TSE (CKAN) para "${bad.name}": ${bad.url}. Só https em *.tse.jus.br.`);
  return picked;
}

export type MissingBuContext = {
  round: number;
  uf?: string;
  /** `overtime.json` publicado hoje, se houver. */
  previous?: Pick<OvertimeFile, "status"> | null;
  /** `--allow-unavailable`: aceita conscientemente gravar "indisponível". */
  allowUnavailable?: boolean;
  /** O TSE já publicou os BUs do 2º turno (padrão: `BU_PUBLISHED`). */
  buPublished?: boolean;
};

/**
 * Decide o que fazer quando o catálogo não traz nenhum BU do pedido. Falha alto (lança) quando a ausência
 * não é crível: UF pedida sem arquivo, BUs do 2º turno já publicados ou um `overtime.json` publicado com dados.
 * Assim um catálogo reorganizado pelo TSE não vira o aviso falso "o TSE ainda não publicou".
 */
export function assertBuMissingIsExpected({ round, uf, previous, allowUnavailable = false, buPublished = BU_PUBLISHED }: MissingBuContext): void {
  const hint = "O catálogo do TSE pode ter mudado o nome dos recursos; confira e ajuste o filtro. overtime.json não foi alterado.";
  if (uf) throw new Error(`Nenhum Boletim de Urna do ${round}º turno para a UF ${uf.toUpperCase()} no catálogo do TSE. ${hint}`);
  if (allowUnavailable) return;
  if (previous?.status === "available") {
    throw new Error(`O overtime.json publicado tem dados, mas o catálogo do TSE não trouxe nenhum Boletim de Urna do ${round}º turno. ${hint}`);
  }
  if (round === 2 && buPublished) {
    throw new Error(`O TSE já publicou os Boletins de Urna do 2º turno, mas o catálogo não trouxe nenhum. ${hint}`);
  }
}

/** Caminho publicado do painel das 17h. */
export const PUBLISHED_OVERTIME = "public/data/overtime.json";
/** Destino padrão de um recorte (`--uf` ou `--turno 1`), fora de `public/data`. */
export const PARTIAL_OVERTIME = ".cache/overtime-partial.json";

/**
 * Para onde `pnpm overtime` grava. Um recorte parcial não fecha com os totais publicados e por isso
 * nunca pode ir para `public/data/overtime.json`: vai para `.cache/` ou para um `--out` diferente.
 */
export function overtimeOutFile(out: string | undefined, partial: boolean): string {
  if (!partial) return out ?? PUBLISHED_OVERTIME;
  const file = out ?? PARTIAL_OVERTIME;
  if (path.resolve(file) === path.resolve(PUBLISHED_OVERTIME)) {
    throw new Error(`Recorte parcial (--uf ou --turno diferente de 2) não pode sobrescrever ${PUBLISHED_OVERTIME}; use outro --out.`);
  }
  return file;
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
      closes: closingMinutes(g("DT_ABERTURA"), g("DT_ENCERRAMENTO")),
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
