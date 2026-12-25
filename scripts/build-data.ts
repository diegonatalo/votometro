import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { UFS } from "@/lib/meta";
import { toMunicipalityIndex } from "@/lib/municipality-index";
import { validateAll, validateGeo, validateMunicipalityIndex, validateSources, validateStateMunicipalities } from "@/lib/validation";
import type { Topology } from "topojson-specification";
import type { Candidate, State, Tally, MunicipalityTuple, MunicipalitiesFile, NationalFile, Note, StatesFile, Round1Row } from "@/types";
import { recordedSources, recordSource, toSourcesFile } from "./lib/sources";
import { candidateSq, ELE_T1, ELE_T2, getJson, isJpeg, parseUnit, pool, sourceMeta, toRound1, unitPath } from "./lib/tse";
import { buildGeo } from "./build-geo";
import { buildOvertime } from "./build-overtime";
import { reportChecks } from "./validate";

type MunConfig = {
  abr: { cd: string; mu?: { cd: string; cdi: string; nm: string }[] }[];
};

const OUT = "public/data";

type RawCand = { n: string; sqcand: string; nm: string; nmu: string; st: string; vs?: { sqcand: string; nm: string; nmu: string; sgp: string }[] };
type RawNat = { carg: { agr: { nm: string; com?: string; par: { sg: string; nm: string; cand?: RawCand[] }[] }[] }[] };

const PHOTO_BASE = "https://resultados.tse.jus.br/oficial/ele2026/6258/fotos/br";

const PHOTO_DIR = "public/img/candidatos";

/**
 * Baixa a foto em memória se ela ainda não existe em public/ e a guarda em `pending`; ela só é gravada junto com os
 * dados, depois da validação. O hash registrado é o da foto usada (a que já estava em public/ ou a baixada).
 * Devolve o caminho público.
 */
async function fetchPhoto(rawSq: string, pending: Map<string, Buffer>): Promise<string> {
  const sq = candidateSq(rawSq);
  const dest = `${PHOTO_DIR}/${sq}.jpeg`;
  const url = `/img/candidatos/${sq}.jpeg`;
  const source = `${PHOTO_BASE}/${sq}.jpeg`;
  try {
    const existing = await readFile(dest);
    if (existing.length > 0) {
      recordSource("tse-foto", source, existing);
      return url;
    }
  } catch { /* baixar */ }
  const res = await fetch(source);
  if (!res.ok) throw new Error(`Foto ${sq}: HTTP ${res.status}`);
  const bytes = Buffer.from(await res.arrayBuffer());
  if (!isJpeg(bytes)) throw new Error(`Foto ${sq}: o TSE não devolveu um JPEG`);
  recordSource("tse-foto", source, bytes);
  pending.set(dest, bytes);
  return url;
}

const properName = (s: string) => titleCase(s);

async function buildCandidates(photos: Map<string, Buffer>): Promise<Candidate[]> {
  const raw = (await getJson(unitPath(ELE_T2, "br"))) as RawNat;
  const out: Candidate[] = [];
  for (const agr of raw.carg[0]?.agr ?? []) {
    for (const par of agr.par) {
      for (const c of par.cand ?? []) {
        const id = c.n === "13" ? "lula" : c.n === "22" ? "flavio" : null;
        if (!id) continue;
        const v = c.vs?.[0];
        if (!v) throw new Error(`Vice não encontrado para ${c.nmu}`);
        out.push({
          id, sq: c.sqcand, number: c.n, name: properName(c.nm), ballotName: properName(c.nmu), party: par.sg, partyName: properName(par.nm),
          coalition: agr.com ?? par.sg, electionStatus: c.st, photo: await fetchPhoto(c.sqcand, photos),
          vice: { sq: v.sqcand, name: properName(v.nm), ballotName: properName(v.nmu), party: v.sgp, photo: await fetchPhoto(v.sqcand, photos) },
        });
      }
    }
  }
  return out.sort((a, b) => a.id.localeCompare(b.id));
}

function brasiliaNow(): string {
  return new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" });
}

/** Grava cada arquivo num temporário ao lado e troca pelo definitivo, para não deixar arquivo pela metade. */
async function writeAll(files: Map<string, string | Buffer>): Promise<void> {
  await mkdir(`${OUT}/geo`, { recursive: true });
  await mkdir(PHOTO_DIR, { recursive: true });
  for (const [file, content] of files) {
    await writeFile(`${file}.tmp`, content);
    await rename(`${file}.tmp`, file);
  }
}

async function main() {
  const generatedAt = brasiliaNow();
  const url2 = `https://resultados.tse.jus.br/oficial/ele2026/${ELE_T2}/dados/br/br-c0001-e00${ELE_T2}-u.json`;
  const url1 = `https://resultados.tse.jus.br/oficial/ele2026/${ELE_T1}/dados/br/br-c0001-e00${ELE_T1}-u.json`;

  console.log("2º turno: nacional, UFs e exterior…");
  const nationalUnit = parseUnit(await getJson(unitPath(ELE_T2, "br")));
  const ufCodes = [...UFS.map((u) => u.uf), "ZZ"];
  const ufUnits = await pool(ufCodes, 8, (uf) => getJson(unitPath(ELE_T2, uf)).then(parseUnit));
  const abroad = ufUnits[ufUnits.length - 1]!;

  const stateRows: State[] = UFS.map((u, i) => ({ uf: u.uf, name: u.name, region: u.region, ibgeCode: u.code, ...ufUnits[i]!.tally }));

  console.log("2º turno: municípios…");
  const cfg = (await getJson(`${ELE_T2}/config/mun-e00${ELE_T2}-cm.json`)) as MunConfig;
  const jobs: { uf: string; cd: string; ibge: string; name: string }[] = [];
  for (const a of cfg.abr) {
    if (a.cd === "zz") continue;
    for (const m of a.mu ?? []) jobs.push({ uf: a.cd.toUpperCase(), cd: m.cd, ibge: m.cdi, name: m.nm });
  }
  let done = 0;
  const rows = await pool(jobs, 10, async (j): Promise<MunicipalityTuple> => {
    const p = parseUnit(await getJson(unitPath(ELE_T2, j.uf, j.cd)));
    if (++done % 500 === 0) console.log(`  ${done}/${jobs.length}`);
    const t = p.tally;
    return [j.ibge, titleCase(j.name), j.uf, t.lula, t.flavio, t.blank, t.nullVotes, t.eligible, t.turnout, t.abstentions, t.sections, t.countedSections, t.notInstalled];
  });
  rows.sort((a, b) => a[2].localeCompare(b[2]) || a[1].localeCompare(b[1], "pt-BR"));

  console.log("1º turno…");
  const t1NationalUnit = parseUnit(await getJson(unitPath(ELE_T1, "br")));
  const t1National = toRound1(t1NationalUnit);
  const t1Units = await pool(ufCodes, 8, (uf) => getJson(unitPath(ELE_T1, uf)).then(parseUnit));
  const t1States: Record<string, Round1Row> = {};
  UFS.forEach((u, i) => (t1States[u.uf] = toRound1(t1Units[i]!)));
  const t1Abroad = toRound1(t1Units[t1Units.length - 1]!);

  const meta2 = sourceMeta("TSE — Resultados (2º turno)", url2, nationalUnit, generatedAt);
  const meta1 = sourceMeta("TSE — Resultados (1º turno)", url1, t1NationalUnit, generatedAt);

  const { ids: geoIds, files: geoFiles } = await buildGeo();
  const noGeo = rows.filter((r) => !geoIds.has(r[0])).map((r) => `${r[1]} (${r[2]})`);
  const notes = buildNotes(nationalUnit.tally, abroad.tally, nationalUnit.counting, rows.length, geoIds.size, noGeo);
  const photos = new Map<string, Buffer>();
  const national: NationalFile = {
    candidates: await buildCandidates(photos),
    meta: meta2, national: nationalUnit.tally, abroad: abroad.tally,
    round1: { meta: meta1, national: t1National, abroad: t1Abroad, states: t1States }, notes,
  };
  const states: StatesFile = { meta: meta2, states: stateRows };
  const munis: MunicipalitiesFile = { meta: meta2, rows };

  const byUf = Object.fromEntries(UFS.map(({ uf }) => [uf, { meta: meta2, rows: rows.filter((r) => r[2] === uf) } satisfies MunicipalitiesFile]));
  const topoOf = (name: string) => JSON.parse(geoFiles.get(`${OUT}/geo/${name}.topo.json`)!) as Topology;

  const index = toMunicipalityIndex(munis);
  const overtime = await buildOvertime(generatedAt);
  // Os arquivos de origem (TSE e IBGE) com o SHA-256 dos bytes usados, para conferir e reproduzir a ingestão.
  const sources = toSourcesFile(recordedSources(), generatedAt);

  // Valida tudo em memória: se algo não fechar, public/data e as fotos ficam como estavam.
  console.log("\nValidação dos totais:");
  const ok = reportChecks([
    ...validateAll(national, states, munis, overtime),
    validateMunicipalityIndex(index, munis),
    ...validateStateMunicipalities(byUf, munis),
    ...validateGeo(topoOf("estados"), Object.fromEntries(UFS.map(({ uf }) => [uf, topoOf(`municipios-${uf}`)])), munis),
    ...validateSources(sources),
  ]);
  if (!ok) {
    console.error("Nada foi gravado em public/data nem em public/img.");
    process.exit(1);
  }

  const files = new Map<string, string | Buffer>([...geoFiles, ...photos]);
  files.set(`${OUT}/national.json`, JSON.stringify(national));
  files.set(`${OUT}/states.json`, JSON.stringify(states));
  files.set(`${OUT}/municipios.json`, JSON.stringify(munis));
  files.set(`${OUT}/municipios-index.json`, JSON.stringify(index));
  for (const { uf } of UFS) files.set(`${OUT}/municipios-${uf}.json`, JSON.stringify(byUf[uf]));
  files.set(`${OUT}/overtime.json`, JSON.stringify(overtime));
  files.set(`${OUT}/sources.json`, JSON.stringify(sources));
  await writeAll(files);
  console.log(`Escritos: ${files.size} arquivos em ${OUT} (${rows.length} municípios)`);
}

function titleCase(s: string): string {
  const small = new Set(["DE", "DA", "DO", "DAS", "DOS", "E"]);
  return s
    .toLocaleLowerCase("pt-BR")
    .split(" ")
    .map((w, i) => (i > 0 && small.has(w.toUpperCase()) ? w : w.replace(/(^|['\-])(\p{L})/gu, (_m, a: string, b: string) => a + b.toLocaleUpperCase("pt-BR"))))
    .join(" ");
}

function buildNotes(t: Tally, ext: Tally, counting: string, nMunis: number, nGeo: number, noGeo: string[]): Note[] {
  const pct = ((t.abstentions / t.eligible) * 100).toFixed(2).replace(".", ",");
  const f = (n: number) => n.toLocaleString("pt-BR");
  const notes: Note[] = [
    {
      id: "abstencao",
      title: `Abstenção: ${pct}% no arquivo do TSE`,
      text: `O arquivo oficial do TSE registra ${f(t.abstentions)} abstenções entre ${f(t.eligible)} eleitores aptos (${pct}%). Veículos de imprensa citam valores arredondados entre 19% e 19,2%. Este site exibe o valor calculado a partir do arquivo do TSE.`,
    },
    {
      id: "nao-instaladas",
      title: "Eleitores em seções não instaladas",
      text: `${f(t.notInstalled)} eleitores aptos (${f(ext.notInstalled)} no exterior) estavam em seções não instaladas. Eles contam como aptos, mas não entram em comparecimento nem em abstenção; por isso aptos = comparecimento + abstenção + ${f(t.notInstalled)}.`,
    },
    {
      id: "nulos",
      title: "Votos nulos",
      text: "Votos nulos incluem os nulos técnicos. Brancos e nulos não entram no cálculo de percentual dos votos válidos.",
    },
    {
      id: "referencia",
      title: "Data/hora de referência",
      text: `Os números vêm do arquivo de totalização do TSE com última totalização em ${counting}. Cada seção do site indica a fonte e a referência.`,
    },
    {
      id: "exterior",
      title: "Exterior",
      text: "O voto no exterior é contado como território próprio, já somado ao total nacional, e não aparece no mapa.",
    },
  ];
  if (nMunis !== nGeo) {
    notes.push({
      id: "geometria",
      title: `Municípios: ${f(nMunis)} com resultado, ${f(nGeo)} no mapa`,
      text: `A malha do IBGE usada no mapa não traz geometria para: ${noGeo.join(", ")}. Esses municípios têm resultado no TSE, estão nos totais do estado e aparecem na busca e na lista, mas não são desenhados no mapa.`,
    });
  }
  return notes;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
