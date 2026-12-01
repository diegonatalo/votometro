import { describe, expect, it } from "vitest";
import { fromIndexRow, indexMatches, toMunicipalityIndex } from "@/lib/municipality-index";
import type { MunicipalitiesFile } from "@/types";

const meta = { source: "teste", url: "https://exemplo.test", reference: "r", generatedAt: "g" };
const munis: MunicipalitiesFile = {
  meta,
  rows: [
    ["1200013", "Acrelândia", "AC", 1, 2, 3, 4, 20, 10, 9, 1, 1, 1],
    ["3550308", "São Paulo", "SP", 5, 6, 7, 8, 40, 26, 13, 2, 2, 1],
  ],
};

describe("toMunicipalityIndex", () => {
  it("guarda só código IBGE, nome e UF, na mesma ordem", () => {
    expect(toMunicipalityIndex(munis)).toEqual({
      rows: [
        ["1200013", "Acrelândia", "AC"],
        ["3550308", "São Paulo", "SP"],
      ],
    });
  });

  it("vira o objeto que a busca usa", () => {
    expect(fromIndexRow(["3550308", "São Paulo", "SP"])).toEqual({ ibge: "3550308", name: "São Paulo", uf: "SP" });
  });
});

describe("indexMatches", () => {
  it("aceita o índice derivado do próprio arquivo", () => {
    expect(indexMatches(toMunicipalityIndex(munis), munis)).toBe(true);
  });

  it("recusa índice com nome, ordem ou município diferente", () => {
    const index = toMunicipalityIndex(munis);
    expect(indexMatches({ rows: [index.rows[1]!, index.rows[0]!] }, munis)).toBe(false);
    expect(indexMatches({ rows: [index.rows[0]!] }, munis)).toBe(false);
    expect(indexMatches({ rows: [index.rows[0]!, ["3550308", "Sao Paulo", "SP"]] }, munis)).toBe(false);
  });
});
