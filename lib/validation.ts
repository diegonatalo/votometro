import { BU_PUBLISHED, EXPECTED, UFS } from "./meta";
import { indexMatches } from "./municipality-index";
import { CUTOFF_MIN } from "./overtime-cutoff";
import { sumUp, winner } from "./stats";
import type { MunicipalitiesFile, MunicipalityIndexFile, MunicipalityTuple, NationalFile, OvertimeFile, OvertimeGroup, SourceKind, SourcesFile, StatesFile, Tally } from "@/types";

export type Check = {
  level: "ok" | "error" | "info";
  text: string;
};

const eq = (a: number, b: number) => a === b;
const n = (x: number) => x.toLocaleString("pt-BR");

/** Caminho público da foto de um candidato: o `sqcand` do TSE, só dígitos. */
export const CANDIDATE_PHOTO = /^\/img\/candidatos\/\d{1,15}\.jpeg$/;

/** Valida os arquivos gerados contra os totais nacionais conferidos. */
export function validateAll(national: NationalFile, states: StatesFile, munis: MunicipalitiesFile, overtime: OvertimeFile): Check[] {
  const out: Check[] = [];
  const check = (cond: boolean, ok: string, err: string) => out.push(cond ? { level: "ok", text: ok } : { level: "error", text: err });
  const info = (text: string) => out.push({ level: "info", text });

  const nat = national.national;
  const sum = sumUp([...states.states, national.abroad]);

  for (const k of ["lula", "flavio", "blank", "nullVotes", "eligible", "turnout", "abstentions", "notInstalled", "sections"] as const) {
    check(eq(sum[k], nat[k]), `Estados + exterior = nacional (${k}: ${n(nat[k])})`, `Soma estados + exterior (${k}) = ${n(sum[k])} ≠ nacional ${n(nat[k])}`);
  }

  check(eq(nat.lula, EXPECTED.turno2.lula), `Lula = ${n(EXPECTED.turno2.lula)}`, `Lula ${n(nat.lula)} ≠ esperado ${n(EXPECTED.turno2.lula)}`);
  check(eq(nat.flavio, EXPECTED.turno2.flavio), `Flávio = ${n(EXPECTED.turno2.flavio)}`, `Flávio ${n(nat.flavio)} ≠ esperado ${n(EXPECTED.turno2.flavio)}`);
  check(eq(nat.lula - nat.flavio, EXPECTED.turno2.difference), `Diferença = ${n(EXPECTED.turno2.difference)}`, `Diferença ${n(nat.lula - nat.flavio)} ≠ ${n(EXPECTED.turno2.difference)}`);
  check(eq(nat.sections, EXPECTED.turno2.sections) && nat.countedSections === nat.sections, `Seções: ${n(nat.sections)} (100% totalizadas)`, `Seções ${n(nat.countedSections)}/${n(nat.sections)} (esperado ${n(EXPECTED.turno2.sections)} totalizadas)`);
  check(eq(national.abroad.lula, EXPECTED.abroad.lula) && eq(national.abroad.flavio, EXPECTED.abroad.flavio), `Exterior: Lula ${n(EXPECTED.abroad.lula)} / Flávio ${n(EXPECTED.abroad.flavio)}`, `Exterior ${n(national.abroad.lula)}/${n(national.abroad.flavio)} ≠ ${n(EXPECTED.abroad.lula)}/${n(EXPECTED.abroad.flavio)}`);
  check(national.round1.national.lula === EXPECTED.round1.lula && national.round1.national.flavio === EXPECTED.round1.flavio, "1º turno: Lula 53.879.538 / Flávio 56.104.503", `1º turno ${n(national.round1.national.lula)}/${n(national.round1.national.flavio)} diverge do esperado`);

  const ident = (t: Tally) => t.lula + t.flavio + t.blank + t.nullVotes === t.turnout && t.eligible === t.turnout + t.abstentions + t.notInstalled;
  const bad = [...states.states, national.abroad].filter((t) => !ident(t));
  check(ident(nat) && bad.length === 0, "Identidade: válidos + brancos + nulos = comparecimento; aptos = comparecimento + abstenção + eleitores de seções não instaladas", `Identidade de contagem falhou em ${bad.length} territórios`);

  check(states.states.length === 27, "27 UFs", `${states.states.length} UFs (esperado 27)`);

  let ufsBad = 0;
  for (const e of states.states) {
    const ms = munis.rows.filter((r) => r[2] === e.uf);
    const s = ms.reduce((a, r) => ({ l: a.l + r[3], f: a.f + r[4], b: a.b + r[5], nu: a.nu + r[6], ap: a.ap + r[7], c: a.c + r[8] }), { l: 0, f: 0, b: 0, nu: 0, ap: 0, c: 0 });
    if (s.l !== e.lula || s.f !== e.flavio || s.b !== e.blank || s.nu !== e.nullVotes || s.ap !== e.eligible || s.c !== e.turnout) {
      ufsBad++;
      out.push({ level: "error", text: `${e.uf}: soma dos ${ms.length} municípios (Lula ${n(s.l)}, Flávio ${n(s.f)}) ≠ total da UF (Lula ${n(e.lula)}, Flávio ${n(e.flavio)})` });
    }
  }
  if (ufsBad === 0) out.push({ level: "ok", text: `Soma dos municípios = total de cada UF (27 UFs, ${n(munis.rows.length)} municípios)` });

  const wins = { lula: 0, flavio: 0, tie: 0 };
  for (const e of states.states) wins[winner(e)]++;
  info(`Estados vencidos: Lula ${wins.lula}, Flávio ${wins.flavio}, empate ${wins.tie}`);
  info(`Aptos ${n(nat.eligible)}; comparecimento ${n(nat.turnout)} (${((nat.turnout / nat.eligible) * 100).toFixed(2).replace(".", ",")}%)`);
  const photos = national.candidates.flatMap((c) => [c.photo, c.vice.photo]);
  const badPhotos = photos.filter((p) => !CANDIDATE_PHOTO.test(p));
  check(badPhotos.length === 0, "Fotos dos candidatos em /img/candidatos/<sqcand>.jpeg", `Foto com caminho inesperado: ${badPhotos.join(", ")}`);
  out.push(...validateOvertime(overtime, national, states, munis));
  return out;
}

const GROUP_KEYS = ["sections", "lula", "flavio", "blank", "nullVotes", "turnout"] as const;
const isCount = (x: number) => Number.isInteger(x) && x >= 0;
const addGroups = (a: OvertimeGroup, b: OvertimeGroup): OvertimeGroup => ({
  sections: a.sections + b.sections, lula: a.lula + b.lula, flavio: a.flavio + b.flavio,
  blank: a.blank + b.blank, nullVotes: a.nullVotes + b.nullVotes, turnout: a.turnout + b.turnout,
});

/**
 * Valida o `overtime.json` (seções que fecharam depois das 17h, lidas dos Boletins de Urna) contra os
 * totais já conferidos: os BUs dos estados somam o nacional sem o exterior, UF a UF, e o recorte por
 * município fecha com o da UF. Depois que o TSE publicou os BUs (`buPublished`), um arquivo "indisponível" é erro:
 * só pode vir de uma ingestão que não achou os boletins, e publicaria um aviso falso sobre o TSE.
 */
export function validateOvertime(
  overtime: OvertimeFile,
  national: NationalFile,
  states: StatesFile,
  munis: MunicipalitiesFile,
  buPublished: boolean = BU_PUBLISHED,
): Check[] {
  const out: Check[] = [];
  const check = (cond: boolean, ok: string, err: string) => out.push(cond ? { level: "ok", text: ok } : { level: "error", text: err });
  const tag = "Depois das 17h";

  if (overtime.status === "unavailable") {
    const reason = overtime.reason ?? "sem motivo registrado";
    out.push(
      buPublished
        ? { level: "error", text: `${tag}: indisponível, mas o TSE já publicou os Boletins de Urna do 2º turno (${reason})` }
        : { level: "info", text: `${tag}: indisponível (${reason})` },
    );
    return out;
  }
  const { total, thresholds, byState, byMunicipality } = overtime;
  if (!total || !thresholds || !byState || !byMunicipality) {
    out.push({ level: "error", text: `${tag}: arquivo marcado como disponível sem total, limiares, estados ou municípios` });
    return out;
  }

  check(overtime.round === 2, `${tag}: 2º turno`, `${tag}: turno ${overtime.round} (esperado 2)`);

  const groups = [total.after, total.upTo, ...Object.values(byState).flatMap((g) => [g.after, g.upTo])];
  const counts = [
    ...groups.flatMap((g) => GROUP_KEYS.map((k) => g[k])),
    total.noTime,
    ...thresholds.flatMap((l) => [l.minutes, l.sections]),
    ...Object.values(byMunicipality).flat(),
  ];
  const badCounts = counts.filter((x) => !isCount(x)).length;
  check(badCounts === 0, `${tag}: contagens inteiras e não negativas`, `${tag}: ${badCounts} contagem(ns) negativa(s) ou não inteira(s)`);

  const badIdent = groups.filter((g) => g.lula + g.flavio + g.blank + g.nullVotes !== g.turnout).length;
  check(badIdent === 0, `${tag}: Lula + Flávio + brancos + nulos = comparecimento em cada recorte`, `${tag}: votos ≠ comparecimento em ${badIdent} recorte(s)`);

  const ufs = Object.keys(byState).sort().join(", ");
  const expectedUfs = UFS.map((u) => u.uf).sort().join(", ");
  check(ufs === expectedUfs, `${tag}: as 27 UFs, sem código desconhecido`, `${tag}: UFs [${ufs}] ≠ as 27 UFs`);

  const zero = { sections: 0, lula: 0, flavio: 0, blank: 0, nullVotes: 0, turnout: 0 };
  const ufSum = Object.values(byState).reduce(
    (a, g) => ({ after: addGroups(a.after, g.after), upTo: addGroups(a.upTo, g.upTo) }),
    { after: zero, upTo: zero },
  );
  const sumBad = GROUP_KEYS.filter((k) => ufSum.after[k] !== total.after[k] || ufSum.upTo[k] !== total.upTo[k]);
  check(sumBad.length === 0, `${tag}: soma das UFs = total`, `${tag}: soma das UFs ≠ total (${sumBad.join(", ")})`);

  // Os BUs cobrem só as seções no Brasil: o recorte inteiro é o nacional menos o exterior.
  const nat = national.national;
  const ab = national.abroad;
  const both = addGroups(total.after, total.upTo);
  check(
    both.sections + total.noTime === nat.sections - ab.sections,
    `${tag}: ${n(both.sections + total.noTime)} seções = nacional − exterior`,
    `${tag}: ${n(both.sections + total.noTime)} seções nos BUs ≠ nacional − exterior (${n(nat.sections - ab.sections)})`,
  );
  if (total.noTime === 0) {
    const natBad = GROUP_KEYS.filter((k) => both[k] !== nat[k] - ab[k]);
    check(natBad.length === 0, `${tag}: votos e comparecimento = nacional − exterior`, `${tag}: total ≠ nacional − exterior (${natBad.join(", ")})`);
    const ufBad = states.states
      .filter((s) => {
        const g = byState[s.uf];
        return !g || GROUP_KEYS.some((k) => g.after[k] + g.upTo[k] !== s[k]);
      })
      .map((s) => s.uf);
    check(ufBad.length === 0, `${tag}: cada UF = total da UF em states.json`, `${tag}: UF(s) divergente(s) de states.json: ${ufBad.join(", ")}`);
  } else {
    out.push({ level: "info", text: `${tag}: ${n(total.noTime)} seção(ões) sem horário no BU; votos não comparados ao nacional` });
  }

  const ordered = thresholds.every((l, i) => i === 0 || (l.minutes > thresholds[i - 1]!.minutes && l.sections <= thresholds[i - 1]!.sections));
  const atCutoff = thresholds.find((l) => l.minutes === CUTOFF_MIN);
  check(
    ordered && atCutoff?.sections === total.after.sections,
    `${tag}: limiares em ordem; o de ${CUTOFF_MIN} min = ${n(total.after.sections)} seções depois do horário`,
    `${tag}: limiares fora de ordem ou o de ${CUTOFF_MIN} min (${atCutoff ? n(atCutoff.sections) : "ausente"}) ≠ seções depois do horário (${n(total.after.sections)})`,
  );

  const rows = new Map(munis.rows.map((r) => [r[0], r]));
  const perUf = new Map<string, [number, number, number, number]>();
  let unknown = 0;
  let over = 0;
  for (const [ibge, m] of Object.entries(byMunicipality)) {
    const r = rows.get(ibge);
    if (!r) { unknown++; continue; }
    if (m[0] > r[10] || m[1] > r[3] || m[2] > r[4] || m[3] > r[8]) over++;
    const acc = perUf.get(r[2]) ?? [0, 0, 0, 0];
    perUf.set(r[2], [acc[0] + m[0], acc[1] + m[1], acc[2] + m[2], acc[3] + m[3]]);
  }
  check(unknown === 0, `${tag}: todos os municípios existem em municipios.json`, `${tag}: ${unknown} código(s) IBGE desconhecido(s)`);
  check(over === 0, `${tag}: nenhum município com mais seções ou votos que o total dele`, `${tag}: ${over} município(s) com seções ou votos acima do total`);
  const muniBad = Object.entries(byState)
    .filter(([uf, g]) => {
      const m = perUf.get(uf) ?? [0, 0, 0, 0];
      return m[0] !== g.after.sections || m[1] !== g.after.lula || m[2] !== g.after.flavio || m[3] !== g.after.turnout;
    })
    .map(([uf]) => uf);
  check(muniBad.length === 0, `${tag}: soma dos municípios = seções depois do horário de cada UF`, `${tag}: soma dos municípios ≠ UF em ${muniBad.join(", ")}`);

  out.push(...validateOpeningHours(overtime.openingHours, rows));
  return out;
}

const isHour = (h: unknown) => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 23;

/**
 * Confere o registro da hora de abertura mais comum (`openingHours`) e informa quantos municípios têm hora
 * mais comum diferente da do estado: neles o fim do horário regular foi deduzido de outra hora, e o número
 * fica auditável. A hora é a dos BUs, não um horário oficial; a divergência é informação, não erro.
 */
function validateOpeningHours(opening: OvertimeFile["openingHours"], rows: Map<string, MunicipalityTuple>): Check[] {
  const tag = "Depois das 17h: hora de abertura";
  if (!opening) {
    return [{ level: "info", text: `${tag} não registrada por município (arquivo gerado antes do registro; entra na próxima ingestão)` }];
  }
  const out: Check[] = [];
  const ufs = Object.keys(opening.byState).sort().join(", ");
  const badState = Object.values(opening.byState).filter((h) => !isHour(h)).length;
  out.push(
    ufs === UFS.map((u) => u.uf).sort().join(", ") && badState === 0
      ? { level: "ok", text: `${tag} mais comum registrada nas 27 UFs` }
      : { level: "error", text: `${tag}: registro por UF incompleto ou com hora inválida (${ufs})` },
  );
  const divergent = Object.entries(opening.divergent);
  const bad = divergent.filter(([ibge, h]) => {
    const r = rows.get(ibge);
    return !r || !isHour(h) || h === opening.byState[r[2]];
  }).length;
  if (bad > 0) {
    out.push({ level: "error", text: `${tag}: ${bad} município(s) divergente(s) desconhecido(s), com hora inválida ou igual à do estado` });
    return out;
  }
  const examples = divergent
    .map(([ibge, h]) => {
      const r = rows.get(ibge)!;
      return { label: `${r[1]} (${r[2]}): ${h}h, no estado ${opening.byState[r[2]]}h`, sort: `${r[2]} ${r[1]}` };
    })
    .sort((a, b) => a.sort.localeCompare(b.sort, "pt-BR"));
  const list = examples.slice(0, 10).map((e) => e.label).join("; ");
  out.push({
    level: "info",
    text:
      divergent.length === 0
        ? `${tag}: em todos os municípios a hora mais comum é a do estado`
        : `${tag}: ${n(divergent.length)} município(s) com hora mais comum diferente da do estado (${list}${divergent.length > 10 ? "; …" : ""})`,
  });
  return out;
}

/** O índice da busca (`municipios-index.json`) tem os mesmos municípios, nomes e UFs de `municipios.json`. */
export function validateMunicipalityIndex(index: MunicipalityIndexFile, munis: MunicipalitiesFile): Check {
  return indexMatches(index, munis)
    ? { level: "ok", text: `Índice da busca = municipios.json (${n(index.rows.length)} municípios)` }
    : { level: "error", text: "municipios-index.json diverge de municipios.json (rode pnpm build-data)" };
}

const SOURCE_KINDS: readonly SourceKind[] = ["tse-resultados", "tse-catalogo", "tse-boletim-de-urna", "tse-foto", "ibge-malha"];
const isSha256 = (s: unknown) => typeof s === "string" && /^[0-9a-f]{64}$/.test(s);

/**
 * Confere o registro dos arquivos de origem (`sources.json`): cada arquivo com tipo conhecido, URL https única,
 * SHA-256 em hexadecimal e tamanho positivo, e ao menos um arquivo de resultados do TSE.
 * Sem o arquivo (`null`, dados gerados antes do registro existir) só avisa.
 */
export function validateSources(sources: SourcesFile | null): Check[] {
  const tag = "Arquivos de origem";
  if (sources === null) {
    return [{ level: "info", text: `${tag}: sources.json ausente (os dados foram gerados antes do registro; entra na próxima ingestão)` }];
  }
  const files = Array.isArray(sources.files) ? sources.files : [];
  const bad = files.filter(
    (f) => !SOURCE_KINDS.includes(f.kind) || typeof f.url !== "string" || !f.url.startsWith("https://") || !isSha256(f.sha256) || !Number.isInteger(f.bytes) || f.bytes <= 0,
  ).length;
  const dup = files.length - new Set(files.map((f) => f.url)).size;
  const results = files.filter((f) => f.kind === "tse-resultados").length;
  const out: Check[] = [];
  const check = (cond: boolean, ok: string, err: string) => out.push(cond ? { level: "ok", text: ok } : { level: "error", text: err });
  check(
    bad === 0 && dup === 0 && results > 0,
    `${tag}: ${n(files.length)} arquivos com SHA-256 (${n(results)} de resultados do TSE)`,
    `${tag}: ${bad} registro(s) inválido(s), ${dup} URL(s) repetida(s), ${results} arquivo(s) de resultados do TSE`,
  );
  return out;
}
