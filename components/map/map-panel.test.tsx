import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Municipality, Tally } from "@/types";
import { MapPanel } from "./map-panel";
import { Tooltip } from "./tooltip";

const tally: Tally = {
  lula: 60,
  flavio: 40,
  blank: 2,
  nullVotes: 3,
  eligible: 120,
  turnout: 105,
  abstentions: 15,
  notInstalled: 0,
  sections: 2,
  countedSections: 2,
};

const muni = (ibge: string, name: string): Municipality => ({ ...tally, ibge, name, uf: "MG" });

const MG = [muni("1", "Belo Horizonte"), muni("2", "Betim"), muni("3", "Contagem")];
const BA = [muni("4", "Ilhéus"), muni("5", "Salvador")];

const Panel = ({ uf = "MG", kind = "uf" }: { uf?: string; kind?: "uf" | "mun" }) => (
  <MapPanel
    entity={{ kind, name: uf, tally }}
    uf={uf}
    candidates={[]}
    municipalities={uf === "MG" ? MG : BA}
    munisLoading={false}
    onBack={vi.fn()}
    onPickMuni={vi.fn()}
  />
);
const renderPanel = () => render(<Panel />);
const listed = () => within(screen.getByRole("list", { name: "Lista de municípios" })).getAllByRole("button").map((b) => b.querySelector("span")!.textContent);

describe("MapPanel", () => {
  it("a lista é uma parada só do Tab, e as setas andam por ela", async () => {
    renderPanel();
    const button = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
    await userEvent.click(screen.getByLabelText("Filtrar municípios"));
    await userEvent.tab();
    expect(button("Belo Horizonte")).toHaveFocus();
    await userEvent.keyboard("{ArrowDown}");
    expect(button("Betim")).toHaveFocus();
    await userEvent.keyboard("{End}{ArrowDown}");
    expect(button("Contagem")).toHaveFocus();
    await userEvent.tab();
    expect(document.body).toHaveFocus();
    // de volta, entra onde estava; se o filtro tirou esse município, entra no primeiro
    await userEvent.tab({ shift: true });
    expect(button("Contagem")).toHaveFocus();
    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "be");
    await userEvent.tab();
    expect(button("Belo Horizonte")).toHaveFocus();
  });

  it("com percentuais iguais na linha, o texto diz quem ficou à frente, ou que é empate", () => {
    const towns = [
      { ...muni("1", "Apiacá"), lula: 2366, flavio: 2365 },
      { ...muni("2", "Itapecerica"), lula: 7062, flavio: 7067 },
      { ...muni("3", "Marquinho"), lula: 1530, flavio: 1530 },
      muni("4", "Betim"),
    ];
    render(
      <MapPanel entity={{ kind: "uf", name: "MG", tally }} uf="MG" candidates={[]} municipalities={towns} munisLoading={false} onBack={vi.fn()} onPickMuni={vi.fn()} />,
    );
    const row = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}`) });
    expect(row("Apiacá")).toHaveAccessibleName(/L 50,0% · F 50,0% Lula à frente por 1 voto$/);
    expect(row("Itapecerica")).toHaveAccessibleName(/L 50,0% · F 50,0% Flávio à frente por 5 votos$/);
    expect(row("Marquinho")).toHaveAccessibleName(/L 50,0% · F 50,0% Empate: votos iguais$/);
    expect(row("Betim")).toHaveAccessibleName(/L 60,0% · F 40,0%$/);
  });

  it("não chama o Distrito Federal de estado", () => {
    render(<Panel uf="DF" />);
    expect(screen.queryByText("Estado")).toBeNull();
    expect(screen.getByText("Unidade da federação")).toBeInTheDocument();
  });

  it("anuncia quantos municípios o filtro achou numa região que já existe", async () => {
    renderPanel();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "Be");
    expect(status).toHaveTextContent("2 municípios");

    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "zzzz");
    expect(status).toHaveTextContent("Nenhum município encontrado.");
  });

  it("ao abrir outro estado, o filtro sai e a ordem escolhida fica", async () => {
    const { rerender } = renderPanel();
    await userEvent.selectOptions(screen.getByLabelText("Ordenar municípios"), "votes");
    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "beti");
    expect(listed()).toEqual(["Betim"]);

    rerender(<Panel uf="BA" />);
    expect(screen.getByLabelText("Filtrar municípios")).toHaveValue("");
    expect(listed()).toEqual(["Ilhéus", "Salvador"]);
    expect(screen.getByLabelText("Ordenar municípios")).toHaveValue("votes");
  });

  it("escolher um município do mesmo estado mantém o filtro", async () => {
    const { rerender } = renderPanel();
    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "beti");
    rerender(<Panel kind="mun" />);
    expect(screen.getByLabelText("Filtrar municípios")).toHaveValue("beti");
    expect(listed()).toEqual(["Betim"]);
  });

  it("diz a base de cada percentual", () => {
    renderPanel();
    expect(
      screen.getByText(
        "Percentuais: candidatos e diferença sobre os votos válidos; brancos e nulos sobre o comparecimento; abstenção e comparecimento sobre os eleitores aptos.",
      ),
    ).toBeInTheDocument();
  });
});

describe("Tooltip", () => {
  it("diz a base de cada percentual", () => {
    render(<Tooltip info={{ name: "Bahia", tally, x: 0, y: 0 }} width={800} height={800} />);
    const tip = screen.getByRole("tooltip");
    expect(tip).toHaveTextContent("Participação: 87,50% dos aptos");
    expect(tip).toHaveTextContent("Votos e margem: % dos válidos");
  });
});
