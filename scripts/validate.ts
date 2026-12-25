import { readFile } from "node:fs/promises";
import { UFS } from "@/lib/meta";
import { validateAll, validateGeo, validateMunicipalityIndex, validateSources, validateStateMunicipalities, type Check } from "@/lib/validation";
import type { Topology } from "topojson-specification";
import type { MunicipalitiesFile, MunicipalityIndexFile, NationalFile, OvertimeFile, SourcesFile, StatesFile } from "@/types";

const read = async <T>(f: string): Promise<T> => JSON.parse(await readFile(`public/data/${f}`, "utf8")) as T;
/** Arquivo opcional: `null` só quando ele não existe; JSON quebrado continua sendo erro. */
const readOptional = <T>(f: string): Promise<T | null> =>
  read<T>(f).catch((e: unknown) => {
    if ((e as { code?: string }).code === "ENOENT") return null;
    throw e;
  });

/** Imprime as conferências e diz se todas passaram. */
export function reportChecks(checks: Check[]): boolean {
  for (const c of checks) {
    const tag = c.level === "ok" ? "  OK  " : c.level === "error" ? " ERRO " : " info ";
    console.log(`[${tag}] ${c.text}`);
  }
  const errors = checks.filter((c) => c.level === "error").length;
  console.log(errors === 0 ? "\nValidação concluída: todos os totais conferem." : `\nValidação FALHOU: ${errors} divergência(s).`);
  return errors === 0;
}

/** Um arquivo por UF, lido na ordem de `UFS` (ex.: `municipios-AC.json`). */
const readByUf = async <T>(file: (uf: string) => string): Promise<Record<string, T>> =>
  Object.fromEntries(await Promise.all(UFS.map(async ({ uf }) => [uf, await read<T>(file(uf))] as const)));

export async function runValidation(): Promise<boolean> {
  const [national, states, munis, index, overtime, sources, byUf, statesTopo, muniTopos] = await Promise.all([
    read<NationalFile>("national.json"),
    read<StatesFile>("states.json"),
    read<MunicipalitiesFile>("municipios.json"),
    read<MunicipalityIndexFile>("municipios-index.json"),
    read<OvertimeFile>("overtime.json"),
    readOptional<SourcesFile>("sources.json"),
    readByUf<MunicipalitiesFile>((uf) => `municipios-${uf}.json`),
    read<Topology>("geo/estados.topo.json"),
    readByUf<Topology>((uf) => `geo/municipios-${uf}.topo.json`),
  ]);
  return reportChecks([
    ...validateAll(national, states, munis, overtime),
    validateMunicipalityIndex(index, munis),
    ...validateStateMunicipalities(byUf, munis),
    ...validateGeo(statesTopo, muniTopos, munis),
    ...validateSources(sources),
  ]);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/validate.ts")) {
  runValidation().then((ok) => process.exit(ok ? 0 : 1));
}
