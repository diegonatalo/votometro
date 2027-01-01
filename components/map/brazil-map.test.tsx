import { readFileSync } from "node:fs";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { BrazilMap } from "@/components/map/brazil-map";
import { loadStatesTopo } from "@/lib/data";
import { UFS } from "@/lib/meta";
import type { State, Tally } from "@/types";

const tally: Tally = { lula: 6, flavio: 4, blank: 0, nullVotes: 0, eligible: 12, turnout: 10, abstentions: 2, notInstalled: 0, sections: 1, countedSections: 1 };
const states: State[] = UFS.map((u) => ({ ...tally, uf: u.uf, name: u.name, region: u.region, ibgeCode: u.code }));
const meta = { source: "teste", url: "https://exemplo.test", reference: "r", generatedAt: "g" };

/** Arquivos que respondem com erro. */
let broken: string[];
const fetchMock = vi.fn(async (url: string) =>
  broken.some((b) => url.includes(b)) ? new Response(null, { status: 500 }) : new Response(readFileSync(`public${url}`)),
);

beforeEach(() => {
  broken = [];
  fetchMock.mockClear();
  vi.stubGlobal("fetch", fetchMock);
  // o jsdom não tem Path2D, ResizeObserver nem canvas
  vi.stubGlobal("Path2D", class {});
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  // sem animação, o enquadramento é aplicado na hora
  vi.spyOn(window, "matchMedia").mockImplementation((query) => ({ matches: query.includes("reduce"), media: query, addEventListener() {}, removeEventListener() {} }) as unknown as MediaQueryList);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const setup = () => render(<BrazilMap states={states} topo={loadStatesTopo()} national={tally} meta={meta} candidates={[]} />);
const openState = async (name: string) => {
  screen.getByRole("button", { name: new RegExp(`^${name}: Lula`) }).focus();
  await userEvent.keyboard("{Enter}");
};
vi.setConfig({ testTimeout: 20_000 });

const MAP_ERROR = "Não foi possível carregar os municípios.";

it("escolher Vitória na busca aproxima mais do que o estado", async () => {
  const { container } = setup();
  const scale = () => Number(/scale\(([\d.]+)\)/.exec(container.querySelector("svg g")?.getAttribute("transform") ?? "")?.[1]);
  await openState("Espírito Santo");
  await screen.findByRole("button", { name: /^Vitória/ });
  const stateScale = scale();
  await userEvent.type(screen.getByRole("combobox", { name: "Buscar município" }), "vitoria es");
  await userEvent.click(await screen.findByRole("option", { name: /^Vitória\s*ES/ }));
  await waitFor(() => expect(scale()).toBeGreaterThan(stateScale));
});

it("o erro ao carregar um estado sai ao trocar para outro e volta ao reabrir o que falhou", async () => {
  broken = ["municipios-ES"];
  setup();
  await openState("Bahia");
  await screen.findByRole("button", { name: /^Salvador/ });
  await openState("Espírito Santo");
  expect(await screen.findByText(MAP_ERROR)).toBeInTheDocument();
  await openState("Bahia");
  expect(screen.queryByText(MAP_ERROR)).toBeNull();
  await openState("Espírito Santo");
  expect(await screen.findByText(MAP_ERROR)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Voltar ao Brasil" }));
  expect(screen.queryByText(MAP_ERROR)).toBeNull();
});

it("se o estado não carrega, o painel não diz que não há municípios, e Tentar de novo leva o foco ao estado", async () => {
  broken = ["municipios-ES"];
  setup();
  await openState("Espírito Santo");
  await screen.findByText(MAP_ERROR);
  expect.soft(screen.queryByText("Nenhum município encontrado.")).toBeNull();
  expect.soft(screen.queryByText("A lista de municípios não carregou.")).not.toBeNull();

  broken = [];
  await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
  expect.soft(screen.getByRole("button", { name: /^Espírito Santo: Lula/ })).toHaveFocus();
  expect(await screen.findByRole("button", { name: /^Vitória/ })).toBeInTheDocument();
  expect(screen.queryByText("A lista de municípios não carregou.")).toBeNull();
});

it("a busca avisa quando o índice falha e tenta de novo", async () => {
  broken = ["municipios-index"];
  setup();
  const input = screen.getByRole("combobox", { name: "Buscar município" });
  await userEvent.type(input, "santos");
  await screen.findByText("Não foi possível carregar a lista de municípios.");
  expect(screen.queryByText("Carregando municípios…")).toBeNull();
  broken = [];
  fetchMock.mockClear();
  await userEvent.click(screen.getByRole("button", { name: "Tentar de novo" }));
  expect(await screen.findByRole("option", { name: /^Santos\s*SP/ })).toBeInTheDocument();
  expect(input).toHaveFocus();
  expect(fetchMock).toHaveBeenCalledTimes(1);
});

it("pela busca, anuncia o resultado do município", async () => {
  setup();
  await userEvent.type(screen.getByRole("combobox", { name: "Buscar município" }), "santos");
  await userEvent.click(await screen.findByRole("option", { name: /^Santos\s*SP/ }));
  expect(await screen.findByText(/^Santos, SP selecionado\. Lula [\d,]+%, Flávio Bolsonaro [\d,]+% dos votos válidos\.$/)).toHaveAttribute("aria-live", "polite");
});

it("pela busca, o empate de verdade é anunciado como empate", async () => {
  setup();
  await userEvent.type(screen.getByRole("combobox", { name: "Buscar município" }), "marquinho");
  await userEvent.click(await screen.findByRole("option", { name: /^Marquinho\s*PR/ }));
  expect(
    await screen.findByText("Marquinho, PR selecionado. Lula 50,00%, Flávio Bolsonaro 50,00% dos votos válidos. Empate: votos iguais."),
  ).toHaveAttribute("aria-live", "polite");
});

it("o estado aberto é marcado como atual no mapa, também com um município escolhido", async () => {
  setup();
  const state = (name: string) => screen.getByRole("button", { name: new RegExp(`^${name}: Lula`) });
  expect(state("Espírito Santo")).toHaveAttribute("aria-current", "false");
  await openState("Espírito Santo");
  expect(state("Espírito Santo")).toHaveAttribute("aria-current", "true");
  expect(state("Bahia")).toHaveAttribute("aria-current", "false");
  await userEvent.click(await screen.findByRole("button", { name: /^Vitória/ }));
  expect(state("Espírito Santo")).toHaveAttribute("aria-current", "true");
  await userEvent.click(screen.getByRole("button", { name: "Voltar ao Brasil" }));
  expect(state("Espírito Santo")).toHaveAttribute("aria-current", "false");
});
