import { describe, expect, it } from "vitest";
import {
  addOvertimeSections,
  closesNextDay,
  closingDelay,
  closingMinutes,
  emptyOvertimeTotals,
  isAfterCutoff,
  minutesOfDay,
  modeOpeningHours,
  splitCsv,
  stateOpeningHour,
  type BuSection,
} from "@/lib/overtime-cutoff";

const hm = (h: number, m = 0) => h * 60 + m;

const sec = (mun: string, opens: number, closes: number, votes: Partial<BuSection> = {}): BuSection => ({
  mun, opens, closes, turnout: 10, lula: 4, flavio: 3, blank: 1, nullVotes: 2, ...votes,
});

describe("splitCsv", () => {
  it("separa por ponto e vírgula e tira as aspas", () => {
    expect(splitCsv('"SP";"71072";"Presidente"')).toEqual(["SP", "71072", "Presidente"]);
  });

  it("mantém ponto e vírgula dentro de aspas e desfaz aspas escapadas", () => {
    expect(splitCsv('"a;b";"diz ""oi""";')).toEqual(["a;b", 'diz "oi"', ""]);
  });
});

describe("minutesOfDay", () => {
  it("converte a data e hora do BU em minutos do dia, com os segundos", () => {
    expect(minutesOfDay("2026-10-25 17:20:30")).toBe(hm(17, 20) + 0.5);
    expect(minutesOfDay("2026-10-25 08:00")).toBe(hm(8));
  });

  it("devolve NaN quando o BU não traz o horário", () => {
    expect(minutesOfDay("")).toBeNaN();
    expect(minutesOfDay(undefined)).toBeNaN();
    expect(minutesOfDay("2026-10-25")).toBeNaN();
  });
});

describe("closingMinutes", () => {
  it("no mesmo dia da abertura, são os minutos do dia", () => {
    expect(closingMinutes("2026-10-25 08:00:00", "2026-10-25 17:15:01")).toBe(minutesOfDay("2026-10-25 17:15:01"));
  });

  it("depois da meia-noite, soma um dia, nos dois formatos de data", () => {
    expect(closingMinutes("2026-10-25 08:00:00", "2026-10-26 00:20:00")).toBe(hm(24, 20));
    expect(closingMinutes("25/10/2026 08:00:00", "26/10/2026 00:20:00")).toBe(hm(24, 20));
    expect(closingMinutes("2026-10-31 08:00:00", "2026-11-01 00:20:00")).toBe(hm(24, 20));
    expect(closesNextDay(hm(24, 20))).toBe(true);
    expect(closesNextDay(hm(23, 59))).toBe(false);
  });

  it("sem a data da abertura, ou com o encerramento num dia anterior, fica só a hora", () => {
    expect(closingMinutes("", "2026-10-26 00:20:00")).toBe(20);
    expect(closingMinutes("2026-10-25 08:00:00", "2026-10-24 17:00:00")).toBe(hm(17));
  });

  it("sem encerramento, devolve NaN", () => {
    expect(closingMinutes("2026-10-25 08:00:00", "")).toBeNaN();
  });
});

describe("modeOpeningHours", () => {
  it("usa a hora cheia de abertura mais comum de cada município", () => {
    const m = modeOpeningHours([
      sec("1", hm(8, 0), NaN), sec("1", hm(8, 2), NaN), sec("1", hm(7, 58), NaN),
      sec("2", hm(7, 1), NaN), sec("2", hm(7, 5), NaN), sec("2", hm(8, 1), NaN),
    ]);
    expect(m.get("1")).toBe(8);
    expect(m.get("2")).toBe(7);
  });

  it("em empate, fica a hora que apareceu primeiro", () => {
    expect(modeOpeningHours([sec("1", hm(7, 59), NaN), sec("1", hm(8, 1), NaN)]).get("1")).toBe(7);
    expect(modeOpeningHours([sec("1", hm(8, 1), NaN), sec("1", hm(7, 59), NaN)]).get("1")).toBe(8);
  });

  it("ignora seções sem horário de abertura", () => {
    const m = modeOpeningHours([sec("1", NaN, NaN), sec("1", NaN, NaN), sec("1", hm(8, 3), NaN), sec("2", NaN, NaN)]);
    expect(m.get("1")).toBe(8);
    expect(m.has("2")).toBe(false);
  });
});

describe("stateOpeningHour", () => {
  it("usa a hora cheia mais comum entre todas as seções da UF, não a dos municípios", () => {
    // Município 1 (3 seções) abre às 8h; municípios 2 e 3 (1 seção cada) às 7h: a UF fica com 8h.
    expect(stateOpeningHour([
      sec("1", hm(8), NaN), sec("1", hm(8, 1), NaN), sec("1", hm(8, 2), NaN), sec("2", hm(7), NaN), sec("3", hm(7, 5), NaN),
    ])).toBe(8);
  });

  it("em empate, fica a hora que apareceu primeiro; sem horário nenhum, não há hora", () => {
    expect(stateOpeningHour([sec("1", hm(7, 59), NaN), sec("2", hm(8, 1), NaN)])).toBe(7);
    expect(stateOpeningHour([sec("1", NaN, NaN)])).toBeUndefined();
    expect(stateOpeningHour([])).toBeUndefined();
  });
});

describe("closingDelay e isAfterCutoff", () => {
  it("abertura padrão às 8h: o horário termina às 17h e a tolerância é de 15 min", () => {
    expect(closingDelay(hm(17, 10), 8)).toBe(10);
    expect(isAfterCutoff(closingDelay(hm(17, 15), 8)!)).toBe(false);
    expect(isAfterCutoff(closingDelay(hm(17, 16), 8)!)).toBe(true);
  });

  it("o corte é exato: 17:15:00 ainda está dentro, 17:15:01 e 00:20 do dia seguinte não", () => {
    const after = (closes: string) => isAfterCutoff(closingDelay(closingMinutes("2026-10-25 08:00:00", closes), 8)!);
    expect(after("2026-10-25 17:15:00")).toBe(false);
    expect(after("2026-10-25 17:15:01")).toBe(true);
    expect(after("2026-10-26 00:20:00")).toBe(true);
  });

  it("município com horário diferente (abre às 7h na hora local): o fim é 16h locais", () => {
    expect(closingDelay(hm(16, 20), 7)).toBe(20);
    expect(isAfterCutoff(closingDelay(hm(16, 5), 7)!)).toBe(false);
  });

  it("sem horário de encerramento ou sem abertura conhecida, não classifica", () => {
    expect(closingDelay(NaN, 8)).toBeNull();
    expect(closingDelay(hm(17, 30), undefined)).toBeNull();
  });
});

describe("addOvertimeSections", () => {
  it("separa as seções pelo corte, soma por UF, por município e conta as sem horário", () => {
    const acc = emptyOvertimeTotals();
    const ibge: Record<string, string> = { "1": "3500001", "2": "3500002" };
    addOvertimeSections(acc, "SP", [
      sec("1", hm(8), hm(17, 5)),
      sec("1", hm(8), hm(17, 40), { lula: 9, flavio: 1, turnout: 12 }),
      sec("1", hm(8), NaN),
      // Município 2 abre às 7h locais: 16h30 é 30 min depois do horário.
      sec("2", hm(7), hm(16, 30)),
      sec("3", NaN, hm(18)),
    ], (mun) => ibge[mun]);

    expect(acc.total.noTime).toBe(2);
    expect(acc.total.after).toEqual({ sections: 2, lula: 13, flavio: 4, blank: 2, nullVotes: 4, turnout: 22 });
    expect(acc.total.upTo.sections).toBe(1);
    expect(acc.byState.SP).toEqual({ after: acc.total.after, upTo: acc.total.upTo });
    expect(acc.byMunicipality).toEqual({ "3500001": [1, 9, 1, 12], "3500002": [1, 4, 3, 10] });
    expect(acc.thresholds.map((t) => t.sections)).toEqual([3, 2, 2, 1, 0]);
  });

  it("registra a hora de abertura da UF e só os municípios em que a hora mais comum é outra (VOT-02)", () => {
    const acc = emptyOvertimeTotals();
    const ibge: Record<string, string> = { "1": "1300001", "2": "1300002", "3": "1300003" };
    addOvertimeSections(acc, "AM", [
      sec("1", hm(7), hm(16)), sec("1", hm(7, 2), hm(16)), sec("1", hm(7, 1), hm(16)),
      // Município 2 abre às 6h locais: corte às 15h locais, sem mudar o corte do município 1.
      sec("2", hm(6), hm(15, 30)), sec("2", hm(6, 3), hm(15)),
      // Município 4 sem código IBGE conhecido: não entra no registro.
      sec("4", hm(9), hm(18)),
    ], (mun) => ibge[mun]);
    expect(acc.openingHours).toEqual({ byState: { AM: 7 }, divergent: { "1300002": 6 } });
    expect(acc.byMunicipality).toEqual({ "1300002": [1, 4, 3, 10] });
  });

  it("UF sem nenhuma seção com horário de abertura não registra hora", () => {
    const acc = emptyOvertimeTotals();
    addOvertimeSections(acc, "AC", [sec("1", NaN, hm(17))], () => "1200001");
    expect(acc.openingHours).toEqual({ byState: {}, divergent: {} });
  });
});
