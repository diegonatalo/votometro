import { expect, test } from "@playwright/test";
import { expectNoA11yViolations } from "./axe";
import { title } from "./fixtures";

const PAGES = [
  { path: "/", heading: /A apuração do 2º turno inteira/ },
  { path: "/app", heading: /Presidente, 2º turno/ },
  { path: "/nao-existe", heading: /Essa página não foi apurada/ },
];

// Sem escolha salva, o tema segue o sistema: o colorScheme do navegador escolhe o tema.
for (const colorScheme of ["light", "dark"] as const) {
  test.describe(`tema ${colorScheme === "dark" ? "escuro" : "claro"}`, () => {
    test.use({ colorScheme });

    for (const { path, heading } of PAGES) {
      test(`${path} sem violações de acessibilidade`, async ({ page }) => {
        await page.goto(path);
        await expect(title(page, heading)).toBeVisible();
        const html = expect(page.locator("html"));
        await (colorScheme === "dark" ? html.toHaveClass(/dark/) : html.not.toHaveClass(/dark/));
        await expectNoA11yViolations(page);
      });
    }
  });
}
