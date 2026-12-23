import { normalize } from "@/lib/format";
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

export type SearchEntry = { m: MunicipalityName; n: string };

export const toSearchEntries = (municipalities: MunicipalityName[]): SearchEntry[] =>
  municipalities.map((m) => ({ m, n: normalize(m.name) }));

/** 0: exato; 1: começa com; 2: contém; -1: não casa. */
const rank = (name: string, q: string) => (name === q ? 0 : name.startsWith(q) ? 1 : name.includes(q) ? 2 : -1);

/**
 * Municípios que casam com a busca, a partir de 2 letras: exato, depois começa com, depois contém. A UF no
 * fim também vale: com o nome exato ("Bom Jesus PB") vem primeiro; com parte dele, depois dos nomes que casam
 * com o texto inteiro ("são pa" é São Paulo).
 */
export function searchMunicipalities(entries: SearchEntry[], query: string, limit = 8): MunicipalityName[] {
  const q = normalize(query);
  if (q.length < 2) return [];
  const [, base, uf] = /^(.{2,}) ([a-z]{2})$/.exec(q) ?? [];
  const groups: MunicipalityName[][] = [[], [], [], [], []];
  for (const { m, n } of entries) {
    let r = rank(n, q);
    if (base && m.uf.toLowerCase() === uf) {
      const byUf = rank(n, base);
      if (byUf === 0) r = 0;
      else if (byUf > 0 && r < 0) r = byUf + 2;
    }
    groups[r]?.push(m);
  }
  return groups.flat().slice(0, limit);
}
