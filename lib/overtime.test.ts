import { describe, expect, it } from "vitest";
import { openingDivergenceLabel, openingDivergenceNote, openingDivergences, overtimeClosingNote, overtimeSummary, unavailableCopy } from "@/lib/overtime";
import type { OvertimeGroup } from "@/types";

const group = (g: Partial<OvertimeGroup>): OvertimeGroup => ({ sections: 0, lula: 0, flavio: 0, blank: 0, nullVotes: 0, turnout: 0, ...g });

describe("overtimeSummary", () => {
  const after = group({ sections: 10, lula: 60, flavio: 30, blank: 4, nullVotes: 6, turnout: 100 });
  const upTo = group({ sections: 90, lula: 540, flavio: 270, blank: 40, nullVotes: 50, turnout: 900 });
  const s = overtimeSummary(after, upTo);

  it("conta todos os votos das seções e o peso deles no total", () => {
    expect(s.votes).toBe(100);
    expect(s.ofAllVotes).toBe(10);
    expect(s.sections).toBe(10);
    expect(s.ofAllSections).toBe(10);
    expect(s.blankNull).toBe(10);
  });

  it("dá a fatia dos válidos e o peso no total de cada candidato, do mais votado ao menos votado", () => {
    expect(s.candidates.map((c) => c.id)).toEqual(["lula", "flavio"]);
    expect(s.candidates[0]).toMatchObject({ votes: 60, ofCandidateTotal: 10 });
    expect(s.candidates[0]!.validShare).toBeCloseTo(66.667, 2);
    expect(s.candidates[1]).toMatchObject({ votes: 30, ofCandidateTotal: 10 });
    expect(s.candidates[1]!.validShare).toBeCloseTo(33.333, 2);
  });

  it("põe na frente quem teve mais votos nessas seções", () => {
    const flip = overtimeSummary(group({ lula: 10, flavio: 20, turnout: 30 }), group({ lula: 100, flavio: 100, turnout: 200 }));
    expect(flip.candidates.map((c) => c.id)).toEqual(["flavio", "lula"]);
  });

  it("não divide por zero sem seções", () => {
    const empty = overtimeSummary(group({}), group({}));
    expect(empty.ofAllVotes).toBe(0);
    expect(empty.candidates.every((c) => c.validShare === 0 && c.ofCandidateTotal === 0)).toBe(true);
  });
});

describe("overtimeClosingNote", () => {
  const total = { after: group({ sections: 1200 }), upTo: group({ sections: 9000 }), noTime: 0 };

  it("conta as seções que fecharam mais de uma hora depois, sem dizer o motivo", () => {
    expect(overtimeClosingNote({ total, thresholds: [{ minutes: 15, sections: 1200 }, { minutes: 60, sections: 1001 }] })).toBe(
      "Dessas 1.200 seções, 1.001 fecharam mais de uma hora depois do horário regular. Os boletins não dizem o motivo.",
    );
    expect(overtimeClosingNote({ total, thresholds: [{ minutes: 60, sections: 1 }] })).toContain("1 fechou mais de uma hora");
  });

  it("sem o limiar de 60 minutos, não inventa a conta", () => {
    expect(overtimeClosingNote({ total, thresholds: [{ minutes: 15, sections: 1200 }] })).toBe("Os boletins não dizem o motivo.");
  });
});

describe("unavailableCopy (VOT-13)", () => {
  it("só diz que o TSE ainda não publicou quando a ingestão registrou isso", () => {
    const c = unavailableCopy({ status: "unavailable", unavailableKind: "not-published" });
    expect(c.eyebrow).toBe("Aguardando o TSE");
    expect(c.text).toContain("O TSE ainda não publicou");
  });

  it("falha de obtenção não culpa o TSE", () => {
    const c = unavailableCopy({ status: "unavailable", unavailableKind: "fetch-failed" });
    expect(c.title).toBe("Não foi possível obter os dados");
    expect(c.text).not.toContain("TSE ainda não publicou");
  });

  it("sem o motivo registrado (ou disponível sem totais), não afirma nada sobre o TSE", () => {
    expect(unavailableCopy({ status: "unavailable" }).title).toBe("Não foi possível obter os dados");
    expect(unavailableCopy({ status: "available" }).title).toBe("Não foi possível obter os dados");
  });
});

describe("hora de abertura diferente da do estado (VOT-02)", () => {
  const ufOf = (ibge: string) => ({ "1300001": "AM", "1300002": "AM", "2600001": "PE", "3500001": "SP" })[ibge];
  const data = {
    openingHours: { byState: { AM: 7, PE: 8, SP: 8 }, divergent: { "1300001": 6, "1300002": 6, "2600001": 9 } },
    byMunicipality: { "2600001": [7, 1, 1, 2] as [number, number, number, number] },
  };

  it("lista os divergentes com a hora do estado, os que têm mais seções depois do horário primeiro", () => {
    expect(openingDivergences(data, ufOf)).toEqual([
      { ibge: "2600001", hour: 9, stateHour: 8, sectionsAfter: 7 },
      { ibge: "1300001", hour: 6, stateHour: 7, sectionsAfter: 0 },
      { ibge: "1300002", hour: 6, stateHour: 7, sectionsAfter: 0 },
    ]);
  });

  it("sem registro no arquivo (gerado antes), não há aviso", () => {
    expect(openingDivergences({ byMunicipality: {} }, ufOf)).toEqual([]);
    expect(openingDivergenceNote(0)).toBeNull();
  });

  it("ignora município sem UF conhecida ou com a mesma hora do estado", () => {
    const odd = { openingHours: { byState: { SP: 8 }, divergent: { "9999999": 6, "3500001": 8 } } };
    expect(openingDivergences(odd, ufOf)).toEqual([]);
  });

  it("o aviso diz a hora dos boletins e a do estado, sem afirmar um horário oficial", () => {
    expect(openingDivergenceLabel({ hour: 6, stateHour: 7 })).toBe("urnas abriram às 6h locais (no estado, 7h)");
    const note = openingDivergenceNote(12)!;
    expect(note).toMatch(/^Em 12 municípios, a hora mais comum de abertura/);
    expect(note).toContain("sem uma tabela oficial de horários");
    expect(openingDivergenceNote(1)).toMatch(/^Em 1 município,/);
  });
});
