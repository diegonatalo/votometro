import { readFile } from "node:fs/promises";
import { validateAll, validateMunicipalityIndex, type Check } from "@/lib/validation";
import type { MunicipalitiesFile, MunicipalityIndexFile, NationalFile, OvertimeFile, StatesFile } from "@/types";

const read = async <T>(f: string): Promise<T> => JSON.parse(await readFile(`public/data/${f}`, "utf8")) as T;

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

export async function runValidation(): Promise<boolean> {
  const [national, states, munis, index, overtime] = await Promise.all([
    read<NationalFile>("national.json"),
    read<StatesFile>("states.json"),
    read<MunicipalitiesFile>("municipios.json"),
    read<MunicipalityIndexFile>("municipios-index.json"),
    read<OvertimeFile>("overtime.json"),
  ]);
  return reportChecks([...validateAll(national, states, munis, overtime), validateMunicipalityIndex(index, munis)]);
}

if (process.argv[1]?.replace(/\\/g, "/").endsWith("scripts/validate.ts")) {
  runValidation().then((ok) => process.exit(ok ? 0 : 1));
}
