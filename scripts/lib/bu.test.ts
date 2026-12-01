import { describe, expect, it } from "vitest";
import type { BuSection } from "@/lib/overtime-cutoff";
import { addBuRow, BU_COLUMNS, parseBuHeader, parseCkanPackage } from "@/scripts/lib/bu";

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

  it("recusa contagem fora do formato, em vez de virar NaN", () => {
    expect(() => addBuRow(new Map(), h, row({ QT_VOTOS: "" }))).toThrow(/QT_VOTOS/);
    expect(() => addBuRow(new Map(), h, row({ QT_COMPARECIMENTO: "x" }))).toThrow(/QT_COMPARECIMENTO/);
  });
});
