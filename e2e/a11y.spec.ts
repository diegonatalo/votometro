import { expect, test } from "@playwright/test";
import { expectNoA11yViolations, expectNoHorizontalScroll } from "./axe";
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

      // o que só rola ou muda de lugar na tela pequena (tabela larga, menu) também passa pelo axe
      test(`${path} sem violações de acessibilidade a 320 px`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 640 });
        await page.goto(path);
        await expect(title(page, heading)).toBeVisible();
        await expectNoA11yViolations(page);
      });
    }
  });
}

// Reflow (WCAG 1.4.10): a 320 px (zoom de 400%) nenhuma tela rola para o lado.
test.describe("320×640 sem rolagem horizontal", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  for (const { path, heading } of PAGES) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(title(page, heading)).toBeVisible();
      await expectNoHorizontalScroll(page);
    });
  }
});

test.describe("foco", () => {
  test("a landing começa pelo Pular para o conteúdo", async ({ page }) => {
    await page.goto("/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Pular para o conteúdo" })).toBeFocused();
  });

  test("← Brasil no painel do mapa devolve o foco ao estado que estava aberto", async ({ page }) => {
    await page.goto("/app");
    const state = page.getByRole("button", { name: /^São Paulo: Lula/ });
    await state.focus();
    await page.keyboard.press("Enter");
    const back = page.getByRole("button", { name: "← Brasil" });
    await expect(back).toBeVisible();
    await back.focus();
    await page.keyboard.press("Enter");
    await expect(back).toBeHidden();
    await expect(state).toBeFocused();
  });

  test("no celular, o cabeçalho fixo não cobre o controle focado", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    // sem a rolagem suave, a posição medida já é a final
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/app");
    const summary = page.locator("summary", { hasText: "Como calculamos" });
    // sobe até ele de baixo para cima, como no Shift+Tab: o navegador o leva ao topo da tela
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await summary.focus();
    const header = await page.locator("header").first().boundingBox();
    const box = await summary.boundingBox();
    expect(box!.y).toBeGreaterThanOrEqual(header!.y + header!.height);
  });
});
