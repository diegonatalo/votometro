import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { fromIndexRow, indexMatches, searchMunicipalities, toMunicipalityIndex, toSearchEntries } from "@/lib/municipality-index";
import type { MunicipalitiesFile, MunicipalityIndexFile } from "@/types";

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

describe("searchMunicipalities", () => {
  const index = JSON.parse(readFileSync("public/data/municipios-index.json", "utf8")) as MunicipalityIndexFile;
  const entries = toSearchEntries(index.rows.map(fromIndexRow));
  const search = (q: string) => searchMunicipalities(entries, q).map((m) => `${m.name}/${m.uf}`);

  it.each([
    ["ji parana", "Ji-Paraná/RO"],
    ["Mogi-Guaçu", "Mogi Guaçu/SP"],
    ["santa barbara doeste", "Santa Bárbara D'Oeste/SP"],
    ["Santa Bárbara d’Oeste", "Santa Bárbara D'Oeste/SP"],
    ["Santana do Livramento", "Sant'Ana do Livramento/RS"],
  ])("acha %s", (q, expected) => {
    expect(search(q)[0]).toBe(expected);
  });

  it.each(["Bom Jesus PB", "bom jesus - pb", "Bom Jesus/PB", "Bom Jesus (PB)", "Bom Jesus — PB"])("aceita a UF no fim: %s", (q) => {
    expect(search(q)[0]).toBe("Bom Jesus/PB");
    expect(search(q).every((m) => m.endsWith("/PB"))).toBe(true);
  });

  it("o nome que casa com o texto inteiro vem antes da UF: \"são pa\" ainda é São Paulo", () => {
    expect(search("são pa")[0]).toMatch(/^São Pa/);
    expect(search("são pa")).toContain("São Paulo/SP");
  });

  it("acha cada município pelo nome e a UF", () => {
    const missing = index.rows.filter(([ibge, name, uf]) => searchMunicipalities(entries, `${name} ${uf}`)[0]?.ibge !== ibge);
    expect(missing).toEqual([]);
  }, 60_000);

  it("não busca com menos de 2 letras", () => {
    expect(search("s")).toEqual([]);
    expect(search("s-")).toEqual([]);
  });
});
