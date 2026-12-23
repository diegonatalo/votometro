import { readFileSync } from "node:fs";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { RoundCompare } from "@/components/sections/round-compare";
import type { NationalFile } from "@/types";

const data = JSON.parse(readFileSync("public/data/national.json", "utf8")) as NationalFile;

it("a tabela que rola para os lados recebe o foco do teclado e tem nome", () => {
  render(<RoundCompare data={data} />);
  const region = screen.getByRole("region", { name: /^Brasil .*tabela do 1º e do 2º turno/ });
  expect(region).toHaveAttribute("tabindex", "0");
  expect(region).toContainElement(screen.getByRole("table", { name: /^Brasil/ }));
});
