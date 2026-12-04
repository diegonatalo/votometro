import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

// WCAG 2.1 níveis A e AA. As boas práticas do axe (best-practice) ficam de fora.
const TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"];

type Options = {
  /**
   * Seletores fora da checagem. Só para falso positivo ou conteúdo de terceiros
   * (canvas/WebGL, mapa), cada um com um comentário dizendo o motivo.
   */
  exclude?: string[];
};

/**
 * Roda o axe na página como está e falha com a lista das violações: regra, impacto, alvo,
 * o motivo quando há um só (o contraste medido, por exemplo) e o link de ajuda.
 */
export const expectNoA11yViolations = async (page: Page, { exclude = [] }: Options = {}) => {
  const builder = new AxeBuilder({ page }).withTags(TAGS);
  for (const selector of exclude) builder.exclude(selector);
  const { violations } = await builder.analyze();
  const found = violations.flatMap((violation) =>
    violation.nodes.map((node) => {
      const checks = [...node.any, ...node.all, ...node.none];
      const reason = checks.length === 1 ? ` (${checks[0].message})` : "";
      return `${violation.id} (${violation.impact}) em ${node.target.join(" ")}: ${violation.help}${reason} — ${violation.helpUrl}`;
    }),
  );
  expect(found, `violações de acessibilidade em ${page.url()}`).toEqual([]);
};
