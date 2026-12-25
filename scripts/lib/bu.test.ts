import { describe, expect, it } from "vitest";
import type { BuSection } from "@/lib/overtime-cutoff";
import path from "node:path";
import {
  addBuRow, assertBuMissingIsExpected, isTseDownloadUrl, BU_COLUMNS, overtimeOutFile, PARTIAL_OVERTIME, parseBuHeader, parseCkanPackage, pickBuResources, PUBLISHED_OVERTIME,
} from "@/scripts/lib/bu";

describe("parseCkanPackage", () => {
  const resource = { name: "AC - Boletim de Urna - Segundo turno - 26.10.2026", url: "https://x/bweb_2t_AC.zip", format: "ZIP" };

  it("devolve os recursos do pacote", () => {
    expect(parseCkanPackage({ success: true, result: { resources: [resource] } })).toEqual([resource]);
  });

  it("aceita recurso sem formato", () => {
    expect(parseCkanPackage({ result: { resources: [{ name: "a", url: "b" }] } })).toEqual([{ name: "a", url: "b", format: "" }]);
  });

  it("recusa resposta fora do formato", () => {
    expect(() => parseCkanPackage(null)).toThrow(/não é um objeto/);
    expect(() => parseCkanPackage({ success: false, error: { message: "Not found" } })).toThrow(/success = false/);
    expect(() => parseCkanPackage({ result: {} })).toThrow(/resources ausente/);
    expect(() => parseCkanPackage({ result: { resources: [{ name: "a" }] } })).toThrow(/recurso 0/);
  });
});

const headerLine = ["DT_GERACAO", ...BU_COLUMNS].map((c) => `"${c}"`).join(";");
const row = (o: Partial<Record<(typeof BU_COLUMNS)[number], string>>) => {
  const base = {
    DS_CARGO_PERGUNTA: "Presidente", CD_MUNICIPIO: "01120", NR_ZONA: "1", NR_SECAO: "10",
    DT_ABERTURA: "2026-10-25 08:00:00", DT_ENCERRAMENTO: "2026-10-25 17:30:00", QT_COMPARECIMENTO: "300",
    QT_VOTOS: "100", DS_TIPO_VOTAVEL: "Nominal", NR_VOTAVEL: "13", ...o,
  };
  return ["25/10/2026", ...BU_COLUMNS.map((c) => base[c])].map((v) => `"${v}"`).join(";");
};

describe("parseBuHeader", () => {
  it("acha a posição de cada coluna usada", () => {
    const h = parseBuHeader(headerLine);
    expect(h.DS_CARGO_PERGUNTA).toBe(1);
    expect(h.NR_VOTAVEL).toBe(BU_COLUMNS.length);
  });

  it("recusa cabeçalho sem alguma coluna, dizendo qual", () => {
    const line = headerLine.replace('"QT_VOTOS"', '"QT_VOTOS_NOMINAIS"');
    expect(() => parseBuHeader(line)).toThrow(/QT_VOTOS/);
  });
});

describe("addBuRow", () => {
  const h = parseBuHeader(headerLine);

  it("soma Lula, Flávio, brancos e nulos por seção, só para Presidente", () => {
    const secs = new Map<string, BuSection>();
    addBuRow(secs, h, row({}));
    addBuRow(secs, h, row({ NR_VOTAVEL: "22", QT_VOTOS: "150" }));
    addBuRow(secs, h, row({ DS_TIPO_VOTAVEL: "Branco", NR_VOTAVEL: "95", QT_VOTOS: "20" }));
    addBuRow(secs, h, row({ DS_TIPO_VOTAVEL: "Nulo", NR_VOTAVEL: "96", QT_VOTOS: "30" }));
    addBuRow(secs, h, row({ DS_CARGO_PERGUNTA: "Governador", QT_VOTOS: "999" }));
    expect([...secs.values()]).toEqual([
      { mun: "01120", opens: 480, closes: 1050, turnout: 300, lula: 100, flavio: 150, blank: 20, nullVotes: 30 },
    ]);
  });

  it("um encerramento depois da meia-noite conta a partir do dia da abertura", () => {
    const secs = new Map<string, BuSection>();
    addBuRow(secs, h, row({ DT_ENCERRAMENTO: "2026-10-26 00:20:00" }));
    expect([...secs.values()][0]?.closes).toBe(24 * 60 + 20);
  });

  it("recusa contagem fora do formato, em vez de virar NaN", () => {
    expect(() => addBuRow(new Map(), h, row({ QT_VOTOS: "" }))).toThrow(/QT_VOTOS/);
    expect(() => addBuRow(new Map(), h, row({ QT_COMPARECIMENTO: "x" }))).toThrow(/QT_COMPARECIMENTO/);
  });
});

describe("pickBuResources", () => {
  const res = (name: string) => ({ name, url: `https://cdn.tse.jus.br/estatistica/${name}.zip`, format: "ZIP" });
  const catalog = [
    res("AC - Boletim de Urna - Segundo turno - 26.10.2026"),
    res("SP - Boletim de Urna - Segundo turno - 26.10.2026"),
    res("SP - Boletim de Urna - Primeiro turno - 05.10.2026"),
    res("SP - Hash do Boletim de Urna - Segundo turno"),
    res("SP - Registro digital do voto - Segundo turno"),
  ];

  it("filtra os BUs do turno, sem os arquivos de hash", () => {
    expect(pickBuResources(catalog, 2).map((r) => r.name.slice(0, 2))).toEqual(["AC", "SP"]);
    expect(pickBuResources(catalog, 1)).toHaveLength(1);
  });

  it("recusa BU fora do TSE ou sem https", () => {
    const bu = "SP - Boletim de Urna - Segundo turno - 26.10.2026";
    for (const url of ["http://cdn.tse.jus.br/bu.zip", "https://tse.jus.br.evil.test/bu.zip", "https://evil.test/tse.jus.br/bu.zip", "file:///etc/passwd"]) {
      expect(() => pickBuResources([{ name: bu, url, format: "ZIP" }], 2)).toThrow(/Endereço inesperado/);
    }
  });

  it("aceita https em tse.jus.br e subdomínios, e ignora recursos que não são BU", () => {
    expect(isTseDownloadUrl("https://cdn.tse.jus.br/a.zip")).toBe(true);
    expect(isTseDownloadUrl("https://tse.jus.br/a.zip")).toBe(true);
    expect(isTseDownloadUrl("nao é url")).toBe(false);
    const other = { name: "SP - Registro digital do voto - Segundo turno", url: "http://evil.test/x.zip", format: "ZIP" };
    expect(pickBuResources([...catalog, other], 2)).toHaveLength(2);
  });

  it("filtra a UF pedida, sem diferenciar maiúsculas", () => {
    expect(pickBuResources(catalog, 2, "sp")).toHaveLength(1);
  });

  it("catálogo renomeado não acha nada (o caso que o guarda abaixo pega)", () => {
    expect(pickBuResources([res("AC - Boletim de Urna - 2º turno - 26.10.2026")], 2)).toEqual([]);
  });
});

describe("assertBuMissingIsExpected (VOT-13)", () => {
  it("falha quando o overtime.json publicado tinha dados", () => {
    expect(() => assertBuMissingIsExpected({ round: 2, previous: { status: "available" }, buPublished: false })).toThrow(/publicado tem dados/);
  });

  it("falha quando os BUs do 2º turno já foram publicados", () => {
    expect(() => assertBuMissingIsExpected({ round: 2, previous: null })).toThrow(/já publicou/);
  });

  it("falha quando a UF pedida não está no catálogo, mesmo com --allow-unavailable", () => {
    expect(() => assertBuMissingIsExpected({ round: 2, uf: "xx", allowUnavailable: true })).toThrow(/UF XX/);
  });

  it("aceita indisponível antes da publicação, ou com --allow-unavailable", () => {
    expect(() => assertBuMissingIsExpected({ round: 2, previous: { status: "unavailable" }, buPublished: false })).not.toThrow();
    expect(() => assertBuMissingIsExpected({ round: 2, previous: { status: "available" }, allowUnavailable: true })).not.toThrow();
    expect(() => assertBuMissingIsExpected({ round: 1, previous: null })).not.toThrow();
  });
});

describe("overtimeOutFile (VOT-14)", () => {
  it("o arquivo completo vai para public/data por padrão", () => {
    expect(overtimeOutFile(undefined, false)).toBe(PUBLISHED_OVERTIME);
    expect(overtimeOutFile("x.json", false)).toBe("x.json");
  });

  it("recorte parcial vai para .cache por padrão ou para o --out pedido", () => {
    expect(overtimeOutFile(undefined, true)).toBe(PARTIAL_OVERTIME);
    expect(overtimeOutFile("tmp/ac.json", true)).toBe("tmp/ac.json");
  });

  it("recorte parcial nunca sobrescreve o arquivo publicado", () => {
    expect(() => overtimeOutFile(PUBLISHED_OVERTIME, true)).toThrow(/não pode sobrescrever/);
    expect(() => overtimeOutFile(path.resolve(PUBLISHED_OVERTIME), true)).toThrow(/não pode sobrescrever/);
    expect(() => overtimeOutFile("./public/data/../data/overtime.json", true)).toThrow(/não pode sobrescrever/);
  });
});
