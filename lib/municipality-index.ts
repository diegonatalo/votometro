import type { MunicipalitiesFile, MunicipalityIndexFile, MunicipalityName } from "@/types";

/** Índice leve da busca de municípios: só código IBGE, nome e UF, na mesma ordem de `municipios.json`. */
export function toMunicipalityIndex(munis: MunicipalitiesFile): MunicipalityIndexFile {
  return { rows: munis.rows.map(([ibge, name, uf]) => [ibge, name, uf]) };
}

export function fromIndexRow([ibge, name, uf]: MunicipalityIndexFile["rows"][number]): MunicipalityName {
  return { ibge, name, uf };
}

/** O índice publicado é exatamente o derivado de `municipios.json` (mesmos municípios, nomes, UFs e ordem). */
export function indexMatches(index: MunicipalityIndexFile, munis: MunicipalitiesFile): boolean {
  return JSON.stringify(index) === JSON.stringify(toMunicipalityIndex(munis));
}
