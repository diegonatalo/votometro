/**
 * Votos em seções que encerraram após o horário regular (17h de Brasília).
 *
 * Fonte: Boletim de Urna (BU) do TSE, dados abertos. Cada BU traz DT_ABERTURA e DT_ENCERRAMENTO da urna
 * (hora local da urna) e os votos da seção. O arquivo NÃO traz a hora de cada voto: o que se mede é o
 * resultado das seções cujo encerramento ocorreu depois do horário regular, nunca os votos dados depois das 17h.
 *
 * Uso: tsx scripts/build-overtime.ts [--turno 2] [--uf AC] [--out caminho.json] [--allow-unavailable]
 *
 * Um recorte (--uf ou --turno 1) grava em .cache/overtime-partial.json, nunca em public/data. Se o catálogo
 * não trouxer os BUs depois que o TSE os publicou, a ingestão falha em vez de gravar "indisponível";
 * --allow-unavailable aceita conscientemente esse resultado.
 */
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { Open } from "unzipper";
import { addOvertimeSections, closesNextDay, CUTOFF_MIN, emptyOvertimeTotals, type BuSection } from "@/lib/overtime-cutoff";
import { validateOvertime, validateSources } from "@/lib/validation";
import type { MunicipalitiesFile, NationalFile, OvertimeFile, SourcesFile, StatesFile } from "@/types";
import {
  addBuRow, assertBuMissingIsExpected, overtimeOutFile, parseBuHeader, parseCkanPackage, pickBuResources, PUBLISHED_OVERTIME, type BuHeader,
} from "./lib/bu";
import { cacheMaxAgeMs, isCacheFresh, mergeSources, recordedSources, recordSource, recordSourceHash, sha256File } from "./lib/sources";
import { ELE_T2, getJson } from "./lib/tse";

const CKAN = "https://dadosabertos.tse.jus.br/api/3/action/package_show?id=resultados-2026-boletim-de-urna";

async function readSections(zipPath: string): Promise<BuSection[]> {
  const dir = await Open.file(zipPath);
  const entry = dir.files.find((f) => f.path.toLowerCase().endsWith(".csv"));
  if (!entry) throw new Error(`CSV não encontrado em ${zipPath}`);
  const stream = entry.stream();
  stream.setEncoding("latin1");
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let header: BuHeader | null = null;
  const secs = new Map<string, BuSection>();
  for await (const line of rl) {
    if (!header) header = parseBuHeader(line);
    else addBuRow(secs, header, line);
  }
  return [...secs.values()];
}

/** O zip abre (diretório central legível)? Um download interrompido deixa o arquivo truncado e falha aqui. */
async function isReadableZip(file: string): Promise<boolean> {
  try {
    await Open.file(file);
    return true;
  } catch {
    return false;
  }
}

/**
 * Baixa o zip para o cache. O cache só vale se o zip abrir e não tiver vencido (`maxAgeMs`, de `--cache-dias`);
 * um zip truncado ou vencido é apagado e baixado de novo. O download vai para um temporário, é conferido
 * (tamanho e leitura) e só então troca o definitivo.
 */
export async function download(url: string, dest: string, maxAgeMs: number = cacheMaxAgeMs()): Promise<void> {
  try {
    const info = await stat(dest);
    const fresh = isCacheFresh(info.mtimeMs, maxAgeMs);
    if (fresh && info.size > 0 && (await isReadableZip(dest))) return;
    console.warn(`  cache ${fresh ? "inválido" : "vencido"} em ${dest}: baixando de novo`);
    await rm(dest, { force: true });
  } catch { /* sem cache: baixar */ }
  await mkdir(path.dirname(dest), { recursive: true });
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} em ${url}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  const expected = Number(res.headers.get("content-length") ?? NaN);
  if (Number.isFinite(expected) && expected !== bytes.length) {
    throw new Error(`Download incompleto de ${url}: ${bytes.length} de ${expected} bytes`);
  }
  const tmp = `${dest}.tmp`;
  await writeFile(tmp, bytes);
  if (!(await isReadableZip(tmp))) {
    await rm(tmp, { force: true });
    throw new Error(`O arquivo baixado de ${url} não é um zip legível`);
  }
  await rename(tmp, dest);
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function fetchCkan(): Promise<ReturnType<typeof parseCkanPackage>> {
  const res = await fetch(CKAN);
  if (!res.ok) throw new Error(`HTTP ${res.status} no catálogo do TSE (${CKAN})`);
  const body = Buffer.from(await res.arrayBuffer());
  let json: unknown;
  try {
    json = JSON.parse(body.toString("utf8"));
  } catch {
    throw new Error(`O catálogo do TSE não respondeu JSON (${CKAN})`);
  }
  recordSource("tse-catalogo", CKAN, body);
  return parseCkanPackage(json);
}

const PUBLISHED_SOURCES = "public/data/sources.json";

/** JSON publicado hoje, ou `null` se não existir ou não for legível. */
async function readJsonOrNull<T>(file: string): Promise<T | null> {
  try {
    return JSON.parse(await readFile(file, "utf8")) as T;
  } catch {
    return null;
  }
}

const readPublished = () => readJsonOrNull<OvertimeFile>(PUBLISHED_OVERTIME);

/** Monta o overtime.json em memória; quem chama valida antes de gravar. */
export async function buildOvertime(generatedAt: string): Promise<OvertimeFile> {
  const round = Number(arg("turno") ?? 2);
  const onlyUf = arg("uf")?.toUpperCase();
  const baseMeta = { source: "TSE — Boletim de Urna (dados abertos)", url: "https://dadosabertos.tse.jus.br/dataset/resultados-2026-boletim-de-urna", reference: "—", generatedAt };

  const wanted = pickBuResources(await fetchCkan(), round, onlyUf);

  if (wanted.length === 0) {
    assertBuMissingIsExpected({ round, uf: onlyUf, previous: await readPublished(), allowUnavailable: process.argv.includes("--allow-unavailable") });
    const out: OvertimeFile = {
      status: "unavailable",
      unavailableKind: "not-published",
      meta: { ...baseMeta, reference: `catálogo consultado em ${generatedAt}` },
      brasiliaCutoff: "17:00",
      reason: `Até a consulta (${generatedAt}), o TSE ainda não publicou nos dados abertos os Boletins de Urna do ${round}º turno. Esse é o único arquivo público com a hora de encerramento de cada seção. Nenhum número foi estimado.`,
    };
    console.log(`Horário de encerramento: BUs do ${round}º turno ainda não publicados. overtime.json marcado como indisponível.`);
    return out;
  }

  // TSE → IBGE (a chave do mapa)
  const cfg = (await getJson(`${ELE_T2}/config/mun-e00${ELE_T2}-cm.json`)) as { abr: { cd: string; mu?: { cd: string; cdi: string }[] }[] };
  const ibgeOf = new Map<string, string>();
  for (const a of cfg.abr) for (const m of a.mu ?? []) ibgeOf.set(`${a.cd.toUpperCase()}|${m.cd.replace(/^0+/, "")}`, m.cdi);

  const acc = emptyOvertimeTotals();
  let ref = "";
  let nextDay = 0;

  for (const f of wanted) {
    const uf = f.name.slice(0, 2).toUpperCase();
    if (uf === "ZZ") continue;
    const zip = path.join(".cache", "bu", path.basename(new URL(f.url).pathname));
    console.log(`BU ${uf}: baixando/lendo…`);
    await download(f.url, zip);
    recordSourceHash("tse-boletim-de-urna", f.url, await sha256File(zip));
    const secs = await readSections(zip);
    nextDay += secs.filter((s) => closesNextDay(s.closes)).length;
    ref = ref || (f.name.match(/\d{2}\.\d{2}\.\d{4}/)?.[0] ?? "");
    addOvertimeSections(acc, uf, secs, (mun) => ibgeOf.get(`${uf}|${mun.replace(/^0+/, "")}`));
  }

  const out: OvertimeFile = {
    status: "available", round, brasiliaCutoff: "17:00",
    meta: { ...baseMeta, reference: `BU ${ref}` },
    ...acc,
  };
  const { total } = acc;
  console.log(`overtime: ${total.after.sections} seções após o corte (> ${CUTOFF_MIN} min depois das 17h), ${total.upTo.sections} dentro; ${total.noTime} sem horário; ${nextDay} encerraram depois da meia-noite.`);
  return out;
}

/** Uso isolado: valida o overtime.json contra os dados já publicados e só grava se a validação passar. */
async function main(): Promise<void> {
  // Recorte por UF (--uf) ou 1º turno não fecham com os totais publicados: não validam e nunca vão para public/data.
  const partial = Boolean(arg("uf")) || (arg("turno") ?? "2") !== "2";
  const outFile = overtimeOutFile(arg("out"), partial);
  const out = await buildOvertime(new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }));
  const read = async <T>(f: string): Promise<T> => JSON.parse(await readFile(`public/data/${f}`, "utf8")) as T;
  const [national, states, munis] = await Promise.all([
    read<NationalFile>("national.json"),
    read<StatesFile>("states.json"),
    read<MunicipalitiesFile>("municipios.json"),
  ]);
  // Publicando o painel, o registro de origens troca o catálogo e os BUs pelos desta execução. Sem um
  // registro anterior (completo, do build-data), não grava um parcial: os outros arquivos ficariam sem hash.
  const published = path.resolve(outFile) === path.resolve(PUBLISHED_OVERTIME);
  const previousSources = published ? await readJsonOrNull<SourcesFile>(PUBLISHED_SOURCES) : null;
  const sources = previousSources
    ? mergeSources(previousSources, recordedSources(), ["tse-catalogo", "tse-boletim-de-urna"], out.meta.generatedAt)
    : null;
  if (!partial) {
    const errors = [...validateOvertime(out, national, states, munis), ...(sources ? validateSources(sources) : [])].filter((c) => c.level === "error");
    if (errors.length > 0) {
      for (const e of errors) console.error(`[ ERRO ] ${e.text}`);
      throw new Error(`Validação do overtime falhou (${errors.length}); ${outFile} não foi alterado.`);
    }
  }
  await mkdir(path.dirname(outFile), { recursive: true });
  await writeFile(`${outFile}.tmp`, JSON.stringify(out));
  await rename(`${outFile}.tmp`, outFile);
  console.log(`Escrito: ${outFile}`);
  if (sources) {
    await writeFile(`${PUBLISHED_SOURCES}.tmp`, JSON.stringify(sources));
    await rename(`${PUBLISHED_SOURCES}.tmp`, PUBLISHED_SOURCES);
    console.log(`Escrito: ${PUBLISHED_SOURCES} (${sources.files.length} arquivos de origem)`);
  } else if (published) {
    console.warn(`${PUBLISHED_SOURCES} não existe: rode pnpm build-data para registrar os hashes de todos os arquivos de origem.`);
  }
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/build-overtime.ts")) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
