import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Overtime } from "@/components/sections/overtime";
import type { MunicipalitiesFile, MunicipalityTuple, OvertimeFile, OvertimeGroup } from "@/types";

const meta = { source: "teste", url: "https://exemplo.test", reference: "BU 26.10.2026", generatedAt: "agora" };
const group = (g: Partial<OvertimeGroup>): OvertimeGroup => ({ sections: 0, lula: 0, flavio: 0, blank: 0, nullVotes: 0, turnout: 0, ...g });
const row = (ibge: string, name: string, uf: string): MunicipalityTuple => [ibge, name, uf, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
const munis: MunicipalitiesFile = {
  meta,
  rows: [row("2600001", "Ilha", "PE"), row("3500001", "Capital", "SP"), row("1300001", "Fronteira", "AM")],
};

const data = (opening?: OvertimeFile["openingHours"]): OvertimeFile => ({
  status: "available", round: 2, meta, brasiliaCutoff: "17:00",
  total: { after: group({ sections: 9, lula: 5, flavio: 4, turnout: 9 }), upTo: group({ sections: 91, lula: 50, flavio: 41, turnout: 91 }), noTime: 0 },
  thresholds: [{ minutes: 15, sections: 9 }],
  byState: { SP: { after: group({ sections: 2, lula: 1, flavio: 1, turnout: 2 }), upTo: group({}) } },
  byMunicipality: { "3500001": [2, 1, 1, 2], "2600001": [7, 4, 3, 7] },
  ...(opening ? { openingHours: opening } : {}),
});

describe("Overtime: hora de abertura diferente da do estado (VOT-02)", () => {
  it("marca o município na lista e explica o aviso, sem afirmar horário oficial", () => {
    render(<Overtime data={data({ byState: { PE: 8, SP: 8, AM: 7 }, divergent: { "2600001": 9, "1300001": 6 } })} munis={munis} />);

    const top = screen.getByRole("heading", { name: "Municípios com mais seções" }).nextElementSibling as HTMLElement;
    const ilha = within(top).getByText("Ilha (PE)").closest("li")!;
    expect(ilha).toHaveTextContent("Atenção: urnas abriram às 9h locais (no estado, 8h)");
    const capital = within(top).getByText("Capital (SP)").closest("li")!;
    expect(capital).not.toHaveTextContent("Atenção");

    const note = screen.getByRole("note", { name: "Hora de abertura diferente da do estado" });
    expect(note).toHaveTextContent("Em 2 municípios, a hora mais comum de abertura das urnas é diferente da mais comum no estado.");
    expect(note).toHaveTextContent("sem uma tabela oficial de horários");
    expect(note).toHaveTextContent("Ilha (PE): urnas abriram às 9h locais (no estado, 8h) · 7 seções depois do horário");
    expect(note).toHaveTextContent("Fronteira (AM): urnas abriram às 6h locais (no estado, 7h) · 0 seções depois do horário");
  });

  it("sem divergência, ou com arquivo gerado antes do registro, não mostra o aviso", () => {
    const { unmount } = render(<Overtime data={data({ byState: { PE: 8, SP: 8 }, divergent: {} })} munis={munis} />);
    expect(screen.queryByRole("note", { name: "Hora de abertura diferente da do estado" })).toBeNull();
    unmount();
    render(<Overtime data={data()} munis={munis} />);
    expect(screen.queryByRole("note", { name: "Hora de abertura diferente da do estado" })).toBeNull();
    expect(screen.queryByText(/Atenção:/)).toBeNull();
  });
});

describe("Overtime: só o que o boletim prova", () => {
  it("conta as seções que fecharam mais de uma hora depois a partir dos dados e não sugere o motivo", () => {
    const d = data();
    d.thresholds!.push({ minutes: 60, sections: 6 });
    const { container } = render(<Overtime data={d} munis={munis} />);
    expect(screen.getByRole("region", { name: "Seções que fecharam depois do horário regular" })).toHaveTextContent(
      "Dessas 9 seções, 6 fecharam mais de uma hora depois do horário regular. Os boletins não dizem o motivo.",
    );
    expect(container).not.toHaveTextContent(/\bfila\b|votaram|votação além/i);
  });
});
