import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { Municipality, Tally } from "@/types";
import { MapPanel } from "./map-panel";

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

const renderPanel = () =>
  render(
    <MapPanel
      entity={{ kind: "uf", name: "Minas Gerais", tally }}
      candidates={[]}
      municipalities={[muni("1", "Belo Horizonte"), muni("2", "Betim"), muni("3", "Contagem")]}
      munisLoading={false}
      onBack={vi.fn()}
      onPickMuni={vi.fn()}
    />,
  );

describe("MapPanel", () => {
  it("anuncia quantos municípios o filtro achou numa região que já existe", async () => {
    renderPanel();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("");

    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "Be");
    expect(status).toHaveTextContent("2 municípios");

    await userEvent.type(screen.getByLabelText("Filtrar municípios"), "zzzz");
    expect(status).toHaveTextContent("Nenhum município encontrado.");
  });
});
