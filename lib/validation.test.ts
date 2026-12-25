import { describe, expect, it } from "vitest";
import { loadNational, loadOvertime, loadStates } from "@/lib/data";
import { EXPECTED, MUNIS_WITHOUT_GEO, UFS } from "@/lib/meta";
import { validateAll, validateGeo, validateMunicipalityIndex, validateOvertime, validateSources, validateStateMunicipalities } from "@/lib/validation";
import type { MunicipalitiesFile, MunicipalityIndexFile, MunicipalityTuple, NationalFile, OvertimeFile, OvertimeGroup, SourceFile, SourcesFile, State, StatesFile, Tally } from "@/types";
import type { Topology } from "topojson-specification";
import { readFileSync } from "node:fs";
import path from "node:path";

const meta = { source: "teste", url: "https://exemplo.test", reference: "01/01/2026 10:00:00", generatedAt: "2026-01-01" };

const zero = (): Tally => ({
  lula: 0, flavio: 0, blank: 0, nullVotes: 0, eligible: 0, turnout: 0, abstentions: 0, notInstalled: 0, sections: 0, countedSections: 0,
});

/** Completa as colunas derivadas: comparecimento e aptos fecham a identidade de contagem. */
const close = (t: Partial<Tally>): Tally => {
  const base = { ...zero(), ...t };
  const turnout = base.lula + base.flavio + base.blank + base.nullVotes;
  return { ...base, turnout, abstentions: 10, notInstalled: 5, eligible: turnout + 15 };
};

/** Dados mínimos que batem com os totais de referência: o país inteiro dentro de SP. */
const fixture = () => {
  const abroad = close({ ...EXPECTED.abroad, sections: 100, countedSections: 100 });
  const rest = {
    lula: EXPECTED.turno2.lula - EXPECTED.abroad.lula,
    flavio: EXPECTED.turno2.flavio - EXPECTED.abroad.flavio,
    sections: EXPECTED.turno2.sections - 100,
  };
  const states: State[] = UFS.map((u) => ({
    ...(u.uf === "SP" ? close({ ...rest, countedSections: rest.sections }) : close({ sections: 0 })),
    uf: u.uf, name: u.name, region: u.region, ibgeCode: u.code,
  }));
  const national = (() => {
    const all = [...states, abroad];
    const sum = zero();
    for (const t of all) for (const k of Object.keys(sum) as (keyof Tally)[]) sum[k] += t[k];
    return sum;
  })();
  const round1 = { lula: EXPECTED.round1.lula, flavio: EXPECTED.round1.flavio, others: 0, blank: 0, nullVotes: 0, eligible: 0, turnout: 0 };
  const noRound1 = { ...round1, lula: 0, flavio: 0 };
  const nationalFile: NationalFile = {
    candidates: [], meta, national, abroad, notes: [],
    round1: { meta, national: round1, abroad: noRound1, states: Object.fromEntries(UFS.map((u) => [u.uf, u.uf === "SP" ? { ...round1 } : { ...noRound1 }])) },
  };
  const rows: MunicipalityTuple[] = states.map((s) => [
    s.ibgeCode + "00001", "Município", s.uf, s.lula, s.flavio, s.blank, s.nullVotes, s.eligible, s.turnout, s.abstentions, s.sections, s.countedSections, s.notInstalled,
  ]);
  const overtimeFile: OvertimeFile = { status: "unavailable", meta, brasiliaCutoff: "17:00", reason: "BUs ainda não publicados" };
  return { nationalFile, statesFile: { meta, states } as StatesFile, munisFile: { meta, rows } as MunicipalitiesFile, overtimeFile };
};

const errorsOf = (f: ReturnType<typeof fixture>) =>
  validateAll(f.nationalFile, f.statesFile, f.munisFile, f.overtimeFile).filter((c) => c.level === "error");

describe("validateAll", () => {
  it("acusa foto de candidato fora de /img/candidatos/<sqcand>.jpeg", () => {
    const f = withOvertime();
    const person = { sq: "1", name: "A", ballotName: "A", party: "P", photo: "/img/candidatos/280001.jpeg" };
    const candidate = { ...person, id: "lula" as const, number: "13", partyName: "P", coalition: "P", electionStatus: "Eleito" };
    f.nationalFile.candidates = [{ ...candidate, vice: person }];
    expect(errorsOf(f)).toEqual([]);
    f.nationalFile.candidates = [{ ...candidate, vice: { ...person, photo: "/img/candidatos/../../x.jpeg" } }];
    expect(errorsOf(f).map((c) => c.text)).toEqual(["Foto com caminho inesperado: /img/candidatos/../../x.jpeg"]);
  });

  it("não acusa erro quando os dados batem com os totais de referência", () => {
    expect(errorsOf(withOvertime())).toEqual([]);
  });

  it("devolve também as linhas informativas", () => {
    const f = withOvertime();
    const levels = validateAll(f.nationalFile, f.statesFile, f.munisFile, f.overtimeFile).map((c) => c.level);
    expect(levels).toContain("ok");
    expect(levels).toContain("info");
  });

  it("acusa quando os votos de Lula não batem", () => {
    const f = withOvertime();
    f.nationalFile.national.lula += 1;
    expect(errorsOf(f).some((e) => e.text.includes("Lula"))).toBe(true);
  });

  it("acusa quando estados + exterior não somam o nacional", () => {
    const f = withOvertime();
    f.statesFile.states[0].flavio += 7;
    expect(errorsOf(f).some((e) => e.text.includes("Soma estados + exterior"))).toBe(true);
  });

  it("acusa quando a soma dos municípios diverge da UF", () => {
    const f = withOvertime();
    f.munisFile.rows[0][3] += 1;
    expect(errorsOf(f).some((e) => e.text.startsWith("AC:"))).toBe(true);
  });

  it("acusa abstenção, seções ou seções não instaladas dos municípios diferentes da UF", () => {
    for (const [column, key] of [[9, "abstentions"], [10, "sections"], [11, "countedSections"], [12, "notInstalled"]] as const) {
      const f = withOvertime();
      f.munisFile.rows[0][column] += 1;
      expect(errorsOf(f).some((e) => e.text.startsWith("AC:") && e.text.includes(key))).toBe(true);
    }
  });

  it("acusa 1º turno em que estados + exterior não somam o nacional", () => {
    const abroad = withOvertime();
    abroad.nationalFile.round1.abroad.lula += 1;
    expect(errorsOf(abroad).map((e) => e.text)).toEqual(["1º turno: estados + exterior ≠ nacional (lula)"]);

    const missing = withOvertime();
    delete missing.nationalFile.round1.states.AC;
    expect(errorsOf(missing).map((e) => e.text)).toEqual(["1º turno: estados + exterior ≠ nacional (falta AC)"]);
  });

  it("acusa quando a identidade de contagem falha", () => {
    const f = withOvertime();
    f.nationalFile.abroad.blank += 1;
    expect(errorsOf(f).some((e) => e.text.includes("Identidade"))).toBe(true);
  });

  it("acusa número de UFs diferente de 27", () => {
    const f = withOvertime();
    f.statesFile.states.pop();
    expect(errorsOf(f).some((e) => e.text.includes("UFs"))).toBe(true);
  });
});

describe("validateStateMunicipalities", () => {
  const byUf = (munis: MunicipalitiesFile): Record<string, MunicipalitiesFile> =>
    structuredClone(Object.fromEntries(UFS.map(({ uf }) => [uf, { meta: munis.meta, rows: munis.rows.filter((r) => r[2] === uf) }])));
  const errorsFor = (change: (files: Record<string, MunicipalitiesFile>) => void) => {
    const { munisFile } = fixture();
    const files = byUf(munisFile);
    change(files);
    return validateStateMunicipalities(files, munisFile).filter((c) => c.level === "error").map((c) => c.text);
  };

  it("aceita as cópias por estado iguais a municipios.json", () => {
    expect(errorsFor(() => {})).toEqual([]);
  });

  it.each(UFS.map((u) => u.uf))("acusa um voto diferente no arquivo de %s", (uf) => {
    expect(errorsFor((files) => { files[uf].rows[0][3] += 1; })).toEqual([expect.stringContaining(`em ${uf} `)]);
  });

  it("acusa município a menos, referência antiga e arquivo ausente", () => {
    expect(errorsFor((files) => { files.BA.rows.pop(); })).toHaveLength(1);
    expect(errorsFor((files) => { files.BA.meta.reference = "25/10/2026 20:00:00"; })).toHaveLength(1);
    expect(errorsFor((files) => { delete files.BA; })).toHaveLength(1);
  });
});

describe("validateGeo", () => {
  const topo = (name: string, ids: string[]): Topology => ({
    type: "Topology",
    arcs: [],
    objects: { [name]: { type: "GeometryCollection", geometries: ids.map((id) => ({ type: "Polygon", arcs: [[0]], properties: { id } })) } },
  });
  /** Uma malha por UF com os municípios dados; o MT tem também um município que o IBGE não desenha. */
  const errorsFor = (change: (ids: Record<string, string[]>) => void) => {
    const { munisFile } = fixture();
    const ids: Record<string, string[]> = { estados: UFS.map((u) => u.uf) };
    for (const [ibge, , uf] of munisFile.rows) ids[uf] = [ibge];
    const mt = munisFile.rows.find((r) => r[2] === "MT")!;
    munisFile.rows.push([MUNIS_WITHOUT_GEO[0], "Sem malha", "MT", ...(mt.slice(3) as number[])] as MunicipalityTuple);
    change(ids);
    const munis = Object.fromEntries(UFS.map(({ uf }) => [uf, topo("municipios", ids[uf])]));
    return validateGeo(topo("estados", ids.estados), munis, munisFile).filter((c) => c.level === "error").map((c) => c.text);
  };

  it("aceita as malhas completas, sem o município que o IBGE não desenha", () => {
    expect(errorsFor(() => {})).toEqual([]);
  });

  it("aceita que esse município passe a ter malha", () => {
    expect(errorsFor((ids) => { ids.MT.push(MUNIS_WITHOUT_GEO[0]); })).toEqual([]);
  });

  it("acusa município sem malha, malha de outro lugar, área repetida e estado ausente", () => {
    expect(errorsFor((ids) => { ids.BA = []; })).toEqual(["Malha BA: falta 2900001"]);
    expect(errorsFor((ids) => { ids.BA.push("3500001"); })).toEqual(["Malha BA: sobra 3500001"]);
    expect(errorsFor((ids) => { ids.BA.push(ids.BA[0]); })).toEqual(["Malha BA: 1 repetido(s)"]);
    expect(errorsFor((ids) => { ids.estados.pop(); })).toEqual(["Malha estados: falta TO"]);
  });

  it("um município sem contorno conta como ausente", () => {
    const { munisFile } = fixture();
    const munis = Object.fromEntries(UFS.map(({ uf }) => [uf, topo("municipios", munisFile.rows.filter((r) => r[2] === uf).map((r) => r[0]))]));
    const collection = munis.AC.objects.municipios as unknown as { geometries: { type: null; arcs?: unknown }[] };
    collection.geometries[0].type = null;
    delete collection.geometries[0].arcs;
    expect(validateGeo(topo("estados", UFS.map((u) => u.uf)), munis, munisFile)).toEqual([{ level: "error", text: "Malha AC: falta 1200001" }]);
  });
});

const group = (t: Pick<Tally, keyof OvertimeGroup>): OvertimeGroup => ({
  sections: t.sections, lula: t.lula, flavio: t.flavio, blank: t.blank, nullVotes: t.nullVotes, turnout: t.turnout,
});
const minus = (a: OvertimeGroup, b: OvertimeGroup) => group({
  sections: a.sections - b.sections, lula: a.lula - b.lula, flavio: a.flavio - b.flavio,
  blank: a.blank - b.blank, nullVotes: a.nullVotes - b.nullVotes, turnout: a.turnout - b.turnout,
});

/** overtime.json coerente com o fixture: 10 seções de SP fecharam depois do horário. */
const withOvertime = () => {
  const f = fixture();
  const after = { sections: 10, lula: 6, flavio: 3, blank: 0, nullVotes: 0, turnout: 9 };
  const none = group({ sections: 0, lula: 0, flavio: 0, blank: 0, nullVotes: 0, turnout: 0 });
  const byState = Object.fromEntries(f.statesFile.states.map((s) => {
    const a = s.uf === "SP" ? after : none;
    return [s.uf, { after: a, upTo: minus(group(s), a) }];
  }));
  const sum = (k: "after" | "upTo") => Object.values(byState).reduce((acc, g) => group({
    sections: acc.sections + g[k].sections, lula: acc.lula + g[k].lula, flavio: acc.flavio + g[k].flavio,
    blank: acc.blank + g[k].blank, nullVotes: acc.nullVotes + g[k].nullVotes, turnout: acc.turnout + g[k].turnout,
  }), none);
  const sp = f.munisFile.rows.find((r) => r[2] === "SP")![0];
  const overtime: OvertimeFile = {
    status: "available", round: 2, meta, brasiliaCutoff: "17:00",
    total: { after: sum("after"), upTo: sum("upTo"), noTime: 0 },
    thresholds: [{ minutes: 1, sections: 30 }, { minutes: 5, sections: 20 }, { minutes: 15, sections: 10 }, { minutes: 30, sections: 4 }, { minutes: 60, sections: 0 }],
    byState,
    byMunicipality: { [sp]: [10, 6, 3, 9] },
  };
  return { ...f, overtimeFile: overtime, overtime };
};

const overtimeErrors = (f: ReturnType<typeof withOvertime>) =>
  validateOvertime(f.overtime, f.nationalFile, f.statesFile, f.munisFile).filter((c) => c.level === "error");

describe("validateOvertime", () => {
  it("não acusa erro quando os BUs batem com o nacional menos o exterior", () => {
    const f = withOvertime();
    expect(overtimeErrors(f)).toEqual([]);
    expect(errorsOf(f)).toEqual([]);
  });

  it("arquivo indisponível é erro depois que o TSE publicou os BUs (VOT-13)", () => {
    const f = fixture();
    expect(validateOvertime(f.overtimeFile, f.nationalFile, f.statesFile, f.munisFile)).toEqual([
      { level: "error", text: "Depois das 17h: indisponível, mas o TSE já publicou os Boletins de Urna do 2º turno (BUs ainda não publicados)" },
    ]);
    expect(errorsOf(f).some((e) => e.text.includes("já publicou os Boletins de Urna"))).toBe(true);
  });

  it("antes da publicação dos BUs, arquivo indisponível vira só uma linha informativa", () => {
    const f = fixture();
    expect(validateOvertime(f.overtimeFile, f.nationalFile, f.statesFile, f.munisFile, false)).toEqual([
      { level: "info", text: "Depois das 17h: indisponível (BUs ainda não publicados)" },
    ]);
  });

  it("acusa arquivo disponível sem os totais", () => {
    const f = withOvertime();
    delete f.overtime.byState;
    expect(overtimeErrors(f)[0]?.text).toContain("sem total");
  });

  it("acusa total que não bate com o nacional menos o exterior", () => {
    const f = withOvertime();
    f.overtime.total!.upTo.lula -= 5;
    f.overtime.byState!.SP!.upTo.lula -= 5;
    const texts = overtimeErrors(f).map((e) => e.text);
    expect(texts.some((t) => t.includes("nacional − exterior (lula)"))).toBe(true);
    expect(texts.some((t) => t.includes("states.json: SP"))).toBe(true);
  });

  it("acusa seção faltando nos BUs", () => {
    const f = withOvertime();
    f.overtime.total!.upTo.sections -= 1;
    expect(overtimeErrors(f).some((e) => e.text.includes("seções nos BUs"))).toBe(true);
  });

  it("acusa contagem negativa", () => {
    const f = withOvertime();
    f.overtime.byMunicipality![Object.keys(f.overtime.byMunicipality!)[0]!]![3] = -1;
    expect(overtimeErrors(f).some((e) => e.text.includes("negativa"))).toBe(true);
  });

  it("acusa UF desconhecida ou faltando", () => {
    const f = withOvertime();
    f.overtime.byState!.XX = f.overtime.byState!.AC!;
    delete f.overtime.byState!.AC;
    expect(overtimeErrors(f).some((e) => e.text.includes("≠ as 27 UFs"))).toBe(true);
  });

  it("acusa soma das UFs diferente do total", () => {
    const f = withOvertime();
    f.overtime.byState!.SP!.after.flavio += 1;
    f.overtime.byState!.SP!.after.turnout += 1;
    expect(overtimeErrors(f).some((e) => e.text.includes("soma das UFs ≠ total (flavio, turnout)"))).toBe(true);
  });

  it("acusa votos que não somam o comparecimento", () => {
    const f = withOvertime();
    f.overtime.total!.after.blank += 1;
    expect(overtimeErrors(f).some((e) => e.text.includes("votos ≠ comparecimento"))).toBe(true);
  });

  it("acusa município desconhecido, acima do total ou que não fecha com a UF", () => {
    const f = withOvertime();
    f.overtime.byMunicipality!["9999999"] = [1, 1, 0, 1];
    const sp = Object.keys(f.overtime.byMunicipality!)[0]!;
    f.overtime.byMunicipality![sp]![0] = 1e9;
    const texts = overtimeErrors(f).map((e) => e.text);
    expect(texts.some((t) => t.includes("IBGE desconhecido"))).toBe(true);
    expect(texts.some((t) => t.includes("acima do total"))).toBe(true);
    expect(texts.some((t) => t.includes("soma dos municípios ≠ UF em SP"))).toBe(true);
  });

  it("acusa limiar do corte diferente das seções depois do horário", () => {
    const f = withOvertime();
    f.overtime.thresholds![2]!.sections = 9;
    expect(overtimeErrors(f).some((e) => e.text.includes("limiares"))).toBe(true);
  });

  it("com seções sem horário, confere as seções e só informa os votos", () => {
    const f = withOvertime();
    f.overtime.total!.noTime = 1;
    f.overtime.total!.upTo.sections -= 1;
    f.overtime.byState!.SP!.upTo.sections -= 1;
    const checks = validateOvertime(f.overtime, f.nationalFile, f.statesFile, f.munisFile);
    expect(checks.filter((c) => c.level === "error")).toEqual([]);
    expect(checks.some((c) => c.level === "info" && c.text.includes("sem horário"))).toBe(true);
  });
});

describe("validateOvertime: hora de abertura (VOT-02)", () => {
  const withOpening = () => {
    const f = withOvertime();
    const sp = f.munisFile.rows.find((r) => r[2] === "SP")![0];
    const am = f.munisFile.rows.find((r) => r[2] === "AM")![0];
    f.overtime.openingHours = {
      byState: Object.fromEntries(UFS.map((u) => [u.uf, u.uf === "AM" ? 7 : 8])),
      divergent: { [am]: 6 },
    };
    return { ...f, sp, am };
  };
  const infos = (f: ReturnType<typeof withOvertime>) =>
    validateOvertime(f.overtime, f.nationalFile, f.statesFile, f.munisFile).filter((c) => c.level === "info").map((c) => c.text);

  it("informa quantos municípios têm hora de abertura mais comum diferente da do estado, com a hora de cada um", () => {
    const f = withOpening();
    expect(overtimeErrors(f)).toEqual([]);
    expect(infos(f)).toContain("Depois das 17h: hora de abertura: 1 município(s) com hora mais comum diferente da do estado (Município (AM): 6h, no estado 7h)");
  });

  it("sem divergência, diz que todos seguem a hora do estado", () => {
    const f = withOpening();
    f.overtime.openingHours!.divergent = {};
    expect(infos(f).some((t) => t.includes("em todos os municípios a hora mais comum é a do estado"))).toBe(true);
  });

  it("arquivo gerado antes do registro só informa, sem erro", () => {
    const f = withOvertime();
    expect(overtimeErrors(f)).toEqual([]);
    expect(infos(f).some((t) => t.includes("não registrada por município"))).toBe(true);
  });

  it("acusa município desconhecido, hora fora de 0–23, hora igual à do estado e UF faltando", () => {
    for (const mutate of [
      (f: ReturnType<typeof withOpening>) => { f.overtime.openingHours!.divergent["9999999"] = 6; },
      (f: ReturnType<typeof withOpening>) => { f.overtime.openingHours!.divergent[f.am] = 24; },
      (f: ReturnType<typeof withOpening>) => { f.overtime.openingHours!.divergent[f.sp] = 8; },
      (f: ReturnType<typeof withOpening>) => { delete f.overtime.openingHours!.byState.AC; },
    ]) {
      const f = withOpening();
      mutate(f);
      expect(overtimeErrors(f).some((e) => e.text.startsWith("Depois das 17h: hora de abertura"))).toBe(true);
    }
  });
});

describe("validateSources", () => {
  const hash = "a".repeat(64);
  const file = (over: Partial<SourceFile> = {}): SourceFile => ({ kind: "tse-resultados", url: "https://r/br.json", sha256: hash, bytes: 10, ...over });
  const errorsOf = (s: SourcesFile | null) => validateSources(s).filter((c) => c.level === "error");

  it("aceita um registro com hashes válidos e ao menos um arquivo de resultados", () => {
    const checks = validateSources({ generatedAt: "agora", files: [file(), file({ kind: "tse-boletim-de-urna", url: "https://bu/ac.zip" })] });
    expect(checks).toEqual([{ level: "ok", text: expect.stringContaining("2 arquivos com SHA-256") }]);
  });

  it("sem sources.json só avisa (dados gerados antes do registro)", () => {
    expect(validateSources(null)).toEqual([{ level: "info", text: expect.stringContaining("sources.json ausente") }]);
  });

  it("recusa hash fora do formato, tamanho zero, URL sem https, tipo desconhecido e URL repetida", () => {
    expect(errorsOf({ generatedAt: "x", files: [file({ sha256: "abc" })] })).toHaveLength(1);
    expect(errorsOf({ generatedAt: "x", files: [file({ sha256: hash.toUpperCase() })] })).toHaveLength(1);
    expect(errorsOf({ generatedAt: "x", files: [file({ bytes: 0 })] })).toHaveLength(1);
    expect(errorsOf({ generatedAt: "x", files: [file({ url: "http://r/br.json" })] })).toHaveLength(1);
    expect(errorsOf({ generatedAt: "x", files: [file({ kind: "outro" as SourceFile["kind"] })] })).toHaveLength(1);
    expect(errorsOf({ generatedAt: "x", files: [file(), file()] })).toHaveLength(1);
  });

  it("recusa um registro sem nenhum arquivo de resultados do TSE", () => {
    expect(errorsOf({ generatedAt: "x", files: [] })).toHaveLength(1);
    expect(errorsOf({ generatedAt: "x", files: [file({ kind: "ibge-malha" })] })).toHaveLength(1);
  });
});

describe("dados publicados", () => {
  it("public/data bate com os totais de referência (o mesmo que roda no build)", () => {
    const readJson = <T>(file: string) =>
      JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", file), "utf8")) as T;
    const errors = validateAll(
      loadNational(),
      loadStates(),
      readJson<MunicipalitiesFile>("municipios.json"),
      loadOvertime(),
    ).filter((c) => c.level === "error");
    expect(errors).toEqual([]);
  });

  it("o índice da busca (municipios-index.json) bate com municipios.json", () => {
    const readJson = <T>(file: string) =>
      JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", file), "utf8")) as T;
    const check = validateMunicipalityIndex(readJson<MunicipalityIndexFile>("municipios-index.json"), readJson<MunicipalitiesFile>("municipios.json"));
    expect(check.level).toBe("ok");
  });

  it("os arquivos que o mapa lê (municipios-UF.json e malhas) batem com municipios.json", () => {
    const readJson = <T>(file: string) =>
      JSON.parse(readFileSync(path.join(process.cwd(), "public", "data", file), "utf8")) as T;
    const byUf = <T>(file: (uf: string) => string) => Object.fromEntries(UFS.map(({ uf }) => [uf, readJson<T>(file(uf))]));
    const munis = readJson<MunicipalitiesFile>("municipios.json");
    const checks = [
      ...validateStateMunicipalities(byUf<MunicipalitiesFile>((uf) => `municipios-${uf}.json`), munis),
      ...validateGeo(readJson<Topology>("geo/estados.topo.json"), byUf<Topology>((uf) => `geo/municipios-${uf}.topo.json`), munis),
    ];
    expect(checks.map((c) => c.level)).toEqual(["ok", "ok"]);
  });
});
