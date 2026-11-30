/**
 * Votos em seções que encerraram após o horário regular (17h de Brasília).
 *
 * Fonte: Boletim de Urna (BU) do TSE, dados abertos. Cada BU traz DT_ABERTURA e DT_ENCERRAMENTO da urna
 * (hora local da urna) e os votos da seção. O arquivo NÃO traz a hora de cada voto: o que se mede é o
 * resultado das seções cujo encerramento ocorreu depois do horário regular, nunca os votos dados depois das 17h.
 *
 * Uso: tsx scripts/build-overtime.ts [--turno 2] [--uf AC] [--out caminho.json]
 */
import { mkdir, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import readline from "node:readline";
import { Open } from "unzipper";
import { addOvertimeSections, CUTOFF_MIN, emptyOvertimeTotals, minutesOfDay, splitCsv, type BuSection } from "@/lib/overtime-cutoff";
import type { OvertimeFile } from "@/types";
import { ELE_T2, getJson } from "./lib/tse";

const CKAN = "https://dadosabertos.tse.jus.br/api/3/action/package_show?id=resultados-2026-boletim-de-urna";

async function readSections(zipPath: string): Promise<BuSection[]> {
  const dir = await Open.file(zipPath);
  const entry = dir.files.find((f) => f.path.toLowerCase().endsWith(".csv"));
  if (!entry) throw new Error(`CSV não encontrado em ${zipPath}`);
  const stream = entry.stream();
  stream.setEncoding("latin1");
  const rl = readline.createInterface({ input: stream, crlfDelay: Infinity });
  let header: Record<string, number> | null = null;
  const secs = new Map<string, BuSection>();
  for await (const line of rl) {
    if (!header) {
      header = Object.fromEntries(splitCsv(line).map((h, i) => [h.replace(/"/g, ""), i]));
      continue;
    }
    if (!line.includes("Presidente")) continue;
    const c = splitCsv(line);
    const g = (k: string) => c[header![k] ?? -1] ?? "";
    if (g("DS_CARGO_PERGUNTA") !== "Presidente") continue;
    const key = `${g("CD_MUNICIPIO")}|${g("NR_ZONA")}|${g("NR_SECAO")}`;
    let s = secs.get(key);
    if (!s) {
      s = { mun: g("CD_MUNICIPIO"), opens: minutesOfDay(g("DT_ABERTURA")), closes: minutesOfDay(g("DT_ENCERRAMENTO")), turnout: Number(g("QT_COMPARECIMENTO")), lula: 0, flavio: 0, blank: 0, nullVotes: 0 };
      secs.set(key, s);
    }
    const votes = Number(g("QT_VOTOS"));
    const tipo = g("DS_TIPO_VOTAVEL");
    const nr = g("NR_VOTAVEL");
    if (tipo === "Nominal") { if (nr === "13") s.lula += votes; else if (nr === "22") s.flavio += votes; }
    else if (tipo === "Branco") s.blank += votes;
    else if (tipo === "Nulo") s.nullVotes += votes;
  }
  return [...secs.values()];
}

async function download(url: string, dest: string): Promise<void> {
  try { if ((await stat(dest)).size > 0) return; } catch { /* baixar */ }
  await mkdir(path.dirname(dest), { recursive: true });
  const res = await fetch(url);
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status} em ${url}`);
  await writeFile(dest, Buffer.from(await res.arrayBuffer()));
}

type CkanRes = { name: string; url: string; format: string };

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

export async function buildOvertime(generatedAt: string): Promise<void> {
  const round = Number(arg("turno") ?? 2);
  const onlyUf = arg("uf")?.toUpperCase();
  const outFile = arg("out") ?? "public/data/overtime.json";
  const baseMeta = { source: "TSE — Boletim de Urna (dados abertos)", url: "https://dadosabertos.tse.jus.br/dataset/resultados-2026-boletim-de-urna", reference: "—", generatedAt };

  const pkg = (await (await fetch(CKAN)).json()) as { result: { resources: CkanRes[]; metadata_modified: string } };
  const label = round === 2 ? /Segundo turno/i : /Primeiro turno/i;
  const files = pkg.result.resources.filter((r) => /Boletim de Urna/i.test(r.name) && label.test(r.name) && !/Hash/i.test(r.name));
  const wanted = onlyUf ? files.filter((f) => f.name.startsWith(`${onlyUf} -`)) : files;

  if (wanted.length === 0) {
    const out: OvertimeFile = {
      status: "unavailable",
      meta: { ...baseMeta, reference: `catálogo consultado em ${generatedAt}` },
      brasiliaCutoff: "17:00",
      reason: `Até a consulta (${generatedAt}), o TSE ainda não publicou nos dados abertos os Boletins de Urna do ${round}º turno. Esse é o único arquivo público com a hora de encerramento de cada seção. Nenhum número foi estimado.`,
    };
    await writeFile(outFile, JSON.stringify(out));
    console.log(`Horário de encerramento: BUs do ${round}º turno ainda não publicados. overtime.json marcado como indisponível.`);
    return;
  }

  // TSE → IBGE (a chave do mapa)
  const cfg = (await getJson(`${ELE_T2}/config/mun-e00${ELE_T2}-cm.json`)) as { abr: { cd: string; mu?: { cd: string; cdi: string }[] }[] };
  const ibgeOf = new Map<string, string>();
  for (const a of cfg.abr) for (const m of a.mu ?? []) ibgeOf.set(`${a.cd.toUpperCase()}|${m.cd.replace(/^0+/, "")}`, m.cdi);

  const acc = emptyOvertimeTotals();
  let ref = "";

  for (const f of wanted) {
    const uf = f.name.slice(0, 2).toUpperCase();
    if (uf === "ZZ") continue;
    const zip = path.join(".cache", "bu", path.basename(new URL(f.url).pathname));
    console.log(`BU ${uf}: baixando/lendo…`);
    await download(f.url, zip);
    const secs = await readSections(zip);
    ref = ref || (f.name.match(/\d{2}\.\d{2}\.\d{4}/)?.[0] ?? "");
    addOvertimeSections(acc, uf, secs, (mun) => ibgeOf.get(`${uf}|${mun.replace(/^0+/, "")}`));
  }

  const out: OvertimeFile = {
    status: "available", round, brasiliaCutoff: "17:00",
    meta: { ...baseMeta, reference: `BU ${ref}` },
    ...acc,
  };
  await writeFile(outFile, JSON.stringify(out));
  const { total } = acc;
  console.log(`overtime: ${total.after.sections} seções após o corte (> ${CUTOFF_MIN} min depois das 17h), ${total.upTo.sections} dentro; ${total.noTime} sem horário.`);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/build-overtime.ts")) {
  buildOvertime(new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })).catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
