import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import type { SourceFile, SourceKind, SourcesFile } from "@/types";

/**
 * Registro dos arquivos baixados na ingestão (TSE, IBGE), com o SHA-256 dos bytes usados. Vai para
 * `public/data/sources.json` junto com os dados, para dar para conferir de quais arquivos eles saíram.
 */

/** Por quanto tempo um arquivo em `.cache/` vale, se a linha de comando não disser outro prazo. */
export const DEFAULT_CACHE_MAX_AGE_DAYS = 7;
const DAY_MS = 24 * 60 * 60 * 1000;

export const sha256 = (bytes: Buffer | string): string => createHash("sha256").update(bytes).digest("hex");

/** SHA-256 e tamanho de um arquivo em disco, lido em partes (os zips dos BUs são grandes). */
export async function sha256File(file: string): Promise<{ sha256: string; bytes: number }> {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(file)) hash.update(chunk as Buffer);
  return { sha256: hash.digest("hex"), bytes: (await stat(file)).size };
}

/**
 * Prazo do cache em milissegundos, de `--cache-dias N` (0 ignora o cache e baixa tudo de novo).
 * Sem a opção, vale `DEFAULT_CACHE_MAX_AGE_DAYS`. Valor que não é número não negativo interrompe a ingestão.
 */
export function cacheMaxAgeMs(argv: readonly string[] = process.argv): number {
  const i = argv.indexOf("--cache-dias");
  if (i < 0) return DEFAULT_CACHE_MAX_AGE_DAYS * DAY_MS;
  const raw = argv[i + 1];
  const days = Number(raw);
  if (raw === undefined || raw.trim() === "" || !Number.isFinite(days) || days < 0) {
    throw new Error(`--cache-dias precisa de um número de dias (0 ou mais), recebido ${JSON.stringify(raw)}`);
  }
  return days * DAY_MS;
}

/** O arquivo em cache ainda vale? `mtimeMs` é a hora em que ele foi gravado (o download). */
export const isCacheFresh = (mtimeMs: number, maxAgeMs: number, now: number = Date.now()): boolean =>
  maxAgeMs > 0 && now - mtimeMs <= maxAgeMs;

const recorded = new Map<string, SourceFile>();

/** Anota um arquivo baixado (ou lido do cache). A mesma URL registrada de novo fica com o último registro. */
export function recordSource(kind: SourceKind, url: string, bytes: Buffer | string): void {
  const buf = typeof bytes === "string" ? Buffer.from(bytes) : bytes;
  recorded.set(url, { kind, url, sha256: sha256(buf), bytes: buf.length });
}

/** Anota um arquivo cujo hash já foi calculado (ex.: `sha256File`). */
export function recordSourceHash(kind: SourceKind, url: string, hash: { sha256: string; bytes: number }): void {
  recorded.set(url, { kind, url, ...hash });
}

/** Arquivos anotados até agora, em ordem de URL. */
export const recordedSources = (): SourceFile[] => sortSources([...recorded.values()]);

/** Só para testes. */
export const clearRecordedSources = (): void => recorded.clear();

const sortSources = (files: SourceFile[]): SourceFile[] => [...files].sort((a, b) => (a.url < b.url ? -1 : a.url > b.url ? 1 : 0));

export const toSourcesFile = (files: SourceFile[], generatedAt: string): SourcesFile => ({ generatedAt, files: sortSources(files) });

/**
 * Junta os arquivos de uma ingestão parcial (ex.: só `pnpm overtime`) ao registro publicado: os tipos
 * refeitos (`replaced`) saem inteiros do registro antigo e entram os novos; os outros ficam como estavam.
 */
export function mergeSources(previous: SourcesFile | null, fresh: SourceFile[], replaced: readonly SourceKind[], generatedAt: string): SourcesFile {
  const kept = (previous?.files ?? []).filter((f) => !replaced.includes(f.kind));
  const byUrl = new Map([...kept, ...fresh].map((f) => [f.url, f]));
  return toSourcesFile([...byUrl.values()], generatedAt);
}
