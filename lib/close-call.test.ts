import { expect, it } from "vitest";
import { closeCall } from "@/lib/close-call";
import { loadMunicipalities } from "@/lib/data";
import { fmtPct } from "@/lib/format";
import { validPct } from "@/lib/stats";
import { tallyFromTuple } from "@/types";

it("com percentuais iguais na tela, diz quem ficou à frente e por quantos votos", () => {
  expect(closeCall({ lula: 2366, flavio: 2365 }, 1)).toBe("Lula à frente por 1 voto");
  expect(closeCall({ lula: 7062, flavio: 7067 }, 1)).toBe("Flávio à frente por 5 votos");
});

it("o empate de verdade é dito como empate", () => {
  expect(closeCall({ lula: 1530, flavio: 1530 }, 1)).toBe("Empate: votos iguais");
});

it("não diz nada quando as casas mostradas já separam os dois, nem sem votos", () => {
  expect(closeCall({ lula: 2366, flavio: 2365 }, 2)).toBeNull();
  expect(closeCall({ lula: 501, flavio: 499 }, 1)).toBeNull();
  expect(closeCall({ lula: 0, flavio: 0 }, 1)).toBeNull();
});

it("nos dados publicados, nenhum município com percentuais iguais fica sem o texto", () => {
  const same = loadMunicipalities()
    .rows.map(tallyFromTuple)
    .filter((m) => fmtPct(validPct(m).lula, 1) === fmtPct(validPct(m).flavio, 1));
  expect(same.length).toBeGreaterThan(0);
  expect(same.filter((m) => !closeCall(m, 1))).toEqual([]);
});
