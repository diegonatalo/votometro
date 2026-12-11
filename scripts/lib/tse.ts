import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Tally, Round1Row, SourceMeta } from "@/types";
import { cacheMaxAgeMs, isCacheFresh, recordSource } from "./sources";

export const TSE_BASE = "https://resultados.tse.jus.br/oficial/ele2026";
export const ELE_T1 = "6257";
export const ELE_T2 = "6258";
const CACHE_DIR = path.join(".cache", "tse");

/** O `sqcand` do TSE vira nome de arquivo: só dígitos, senão um valor como `../x` gravaria fora da pasta. */
export function candidateSq(sq: unknown): string {
  if (typeof sq !== "string" || !/^\d{1,15}$/.test(sq)) throw new Error(`sqcand inesperado do TSE: ${JSON.stringify(sq)}`);
  return sq;
}

/** Os bytes começam como JPEG (`FF D8 FF`). */
export const isJpeg = (bytes: Uint8Array): boolean => bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Espaça as requisições e pausa tudo quando o servidor do TSE responde 429. */
let nextSlot = 0;
let blockedUntil = 0;
let strikes = 0;
async function throttle(): Promise<void> {
  const now = Date.now();
  const start = Math.max(nextSlot, now, blockedUntil);
  nextSlot = start + 200;
  if (start > now) await sleep(start - now);
}
function penalize(): void {
  strikes++;
  blockedUntil = Math.max(blockedUntil, Date.now() + Math.min(180_000, 30_000 * strikes));
  console.warn(`  429 do TSE: pausando ${Math.round((blockedUntil - Date.now()) / 1000)}s`);
}

/** Só vale tentar de novo em 429 (limite de requisições) e em erros do servidor (5xx). */
export function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/**
 * Baixa um JSON do TSE, com cache em disco e novas tentativas. O cache vale por `cacheMaxAgeMs()`
 * (`--cache-dias`); vencido, o arquivo é baixado de novo. O SHA-256 dos bytes usados (do cache ou do
 * download) fica registrado com `recordSource`, para o `sources.json`.
 */
export async function getJson<T>(relPath: string, opts: { cache?: boolean; maxAgeMs?: number } = {}): Promise<T> {
  const useCache = opts.cache ?? true;
  const url = `${TSE_BASE}/${relPath}`;
  const file = path.join(CACHE_DIR, relPath.replace(/[\\/]/g, "_"));
  if (useCache) {
    try {
      if (isCacheFresh((await stat(file)).mtimeMs, opts.maxAgeMs ?? cacheMaxAgeMs())) {
        const cached = await readFile(file);
        const json = JSON.parse(cached.toString("utf8")) as T;
        recordSource("tse-resultados", url, cached);
        return json;
      }
    } catch {
      /* sem cache válido: baixar */
    }
  }
  let lastErr: unknown;
  for (let attempt = 0; attempt < 30; attempt++) {
    try {
      await throttle();
      const res = await fetch(url, { headers: { "user-agent": "votometro-build/1.0" } });
      if (res.status === 429) penalize();
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} em ${relPath}`);
        // 404 e outros 4xx não mudam com nova tentativa: falha na hora, com a mensagem do status.
        if (!isRetryableStatus(res.status)) throw Object.assign(err, { fatal: true });
        throw err;
      }
      const body = Buffer.from(await res.arrayBuffer());
      const text = body.toString("utf8");
      let json: T;
      try {
        json = JSON.parse(text) as T;
      } catch {
        // Resposta 200 que não é JSON (ex.: página HTML de erro) não muda com nova tentativa: falha na hora.
        throw Object.assign(new Error(`Resposta do TSE não é JSON em ${relPath}: ${JSON.stringify(text.slice(0, 80))}`), { fatal: true });
      }
      if (useCache) {
        await mkdir(CACHE_DIR, { recursive: true });
        await writeFile(file, body);
      }
      recordSource("tse-resultados", url, body);
      return json;
    } catch (err) {
      if ((err as { fatal?: boolean }).fatal) throw err;
      lastErr = err;
      await sleep(Math.min(5000, 300 * (attempt + 1)));
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error(String(lastErr));
}

export async function pool<I, O>(items: I[], size: number, fn: (item: I, idx: number) => Promise<O>): Promise<O[]> {
  const out: O[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(size, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) return;
      out[i] = await fn(items[i] as I, i);
    }
  });
  await Promise.all(workers);
  return out;
}

type RawCand = { n: string; vap?: string };
type RawUnit = {
  dg: string; hg: string; dt: string; ht: string;
  carg: { agr?: { par?: { cand?: RawCand[] }[] }[] }[];
  s: { ts: string; st: string };
  e: { te: string; c: string; a: string; esni: string };
  v: { vb: string; tvn: string };
};

export type ParsedUnit = {
  tally: Tally;
  votesByNumber: Map<string, number>;
  generation: string;
  counting: string;
};

/**
 * Converte uma contagem do TSE (string de dígitos) em número. Campo ausente, vazio ou fora do formato
 * (renomeado, com letras, negativo, fracionário) interrompe a ingestão com o nome do campo, em vez de virar 0 ou NaN.
 */
export function toCount(value: unknown, field: string): number {
  const s = typeof value === "number" ? String(value) : value;
  if (typeof s !== "string" || !/^\d+$/.test(s.trim())) {
    throw new Error(`Formato inesperado no arquivo do TSE: ${field} = ${JSON.stringify(value)}`);
  }
  return Number(s.trim());
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/** Confere a estrutura mínima do arquivo de uma unidade antes de ler os números. */
function assertUnitShape(j: unknown): asserts j is RawUnit {
  const fail = (what: string) => {
    throw new Error(`Formato inesperado no arquivo do TSE: ${what}`);
  };
  if (!isObject(j)) fail("o arquivo não é um objeto JSON");
  const u = j as Record<string, unknown>;
  for (const k of ["s", "e", "v"]) if (!isObject(u[k])) fail(`campo "${k}" ausente`);
  if (!Array.isArray(u.carg)) fail(`campo "carg" ausente`);
  for (const k of ["dg", "hg", "dt", "ht"]) if (typeof u[k] !== "string") fail(`campo "${k}" ausente`);
}

export function parseUnit(raw: unknown): ParsedUnit {
  assertUnitShape(raw);
  const j = raw;
  const votesByNumber = new Map<string, number>();
  for (const agr of j.carg[0]?.agr ?? []) {
    for (const par of agr.par ?? []) {
      for (const c of par.cand ?? []) {
        if (typeof c.n !== "string") throw new Error("Formato inesperado no arquivo do TSE: candidato sem número (n)");
        votesByNumber.set(c.n, c.vap === undefined ? 0 : toCount(c.vap, `cand ${c.n}.vap`));
      }
    }
  }
  const tally: Tally = {
    lula: votesByNumber.get("13") ?? 0,
    flavio: votesByNumber.get("22") ?? 0,
    blank: toCount(j.v.vb, "v.vb"),
    nullVotes: toCount(j.v.tvn, "v.tvn"),
    eligible: toCount(j.e.te, "e.te"),
    turnout: toCount(j.e.c, "e.c"),
    abstentions: toCount(j.e.a, "e.a"),
    notInstalled: toCount(j.e.esni, "e.esni"),
    sections: toCount(j.s.ts, "s.ts"),
    countedSections: toCount(j.s.st, "s.st"),
  };
  return { tally, votesByNumber, generation: `${j.dg} ${j.hg}`, counting: `${j.dt} ${j.ht}` };
}

export function toRound1(p: ParsedUnit): Round1Row {
  let others = 0;
  for (const [n, v] of p.votesByNumber) if (n !== "13" && n !== "22") others += v;
  return {
    lula: p.tally.lula, flavio: p.tally.flavio, others,
    blank: p.tally.blank, nullVotes: p.tally.nullVotes, eligible: p.tally.eligible, turnout: p.tally.turnout,
  };
}

/** Metadados da fonte: a "referência" é a data/hora de geração do arquivo da unidade dada (use o arquivo nacional). */
export function sourceMeta(source: string, url: string, unit: ParsedUnit, generatedAt: string): SourceMeta {
  return { source, url, reference: unit.generation, generatedAt };
}

export function unitPath(ele: string, uf: string, tseMun?: string): string {
  const ufl = uf.toLowerCase();
  return `${ele}/dados/${ufl}/${ufl}${tseMun ?? ""}-c0001-e${ele.padStart(6, "0")}-u.json`;
}
