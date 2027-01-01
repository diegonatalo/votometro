import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { titleCase } from "./lib/title-case";

it.each([
  ["PIO XII", "Pio XII"],
  ["PEDRO II", "Pedro II"],
  ["PIO IX", "Pio IX"],
  ["MORRO CABEÇA NO TEMPO", "Morro Cabeça no Tempo"],
  ["SÃO JOÃO DEL REI", "São João del Rei"],
  ["OLHO D'ÁGUA DAS FLORES", "Olho D'Água das Flores"],
  ["GUAJARÁ-MIRIM", "Guajará-Mirim"],
])("%s vira %s", (raw, name) => expect(titleCase(raw)).toBe(name));

it("os nomes publicados são os que a geração dos dados escreve hoje", () => {
  const index = readFileSync("public/data/municipios-index.json", "utf8");
  const names = [...index.matchAll(/"([^"\d]*\p{L}{2}[^"]*)","[A-Z]{2}"/gu)].map((m) => m[1]);
  expect(names.length).toBeGreaterThan(5_000);
  expect(names.filter((name) => titleCase(name.toLocaleUpperCase("pt-BR")) !== name)).toEqual([]);
});
