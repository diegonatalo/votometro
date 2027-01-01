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

// Entre o celular e o computador, os dois percentuais do topo dividem a linha: cada um cabe na sua coluna.
test.describe("larguras intermediárias em /app", () => {
  for (const width of [640, 768, 800, 820, 875, 1024, 1280]) {
    test(`${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/app");
      await expect(title(page, /Presidente, 2º turno/)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expectNoHorizontalScroll(page);
      const numbers = page.getByRole("region", { name: "Presidente, 2º turno" }).getByRole("article").locator("p.font-display");
      await expect(numbers).toHaveCount(2);
      for (const number of await numbers.all()) {
        const { text, box } = await number.evaluate((el) => ({ text: el.scrollWidth, box: el.clientWidth }));
        expect(text, `largura do percentual em ${width} px`).toBeLessThanOrEqual(box);
      }
    });
  }
});

// Com "50,0%" dos dois lados, só a cor diria quem ficou à frente.
for (const width of [320, 1280]) {
  test(`o município quase empatado diz quem ficou à frente na lista, em ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/app");
    const state = page.getByRole("button", { name: /^Paraná: Lula/ });
    await state.focus();
    await page.keyboard.press("Enter");
    await expect(state).toHaveAttribute("aria-current", "true");

    const list = page.getByRole("list", { name: "Lista de municípios" });
    const close = list.getByRole("button", { name: "Altamira do Paraná L 50,0% · F 50,0% Lula à frente por 1 voto", exact: true });
    await close.scrollIntoViewIfNeeded();
    await expect(close.getByText("Lula à frente por 1 voto")).toBeVisible();
    await expect(list.getByRole("button", { name: "Marquinho L 50,0% · F 50,0% Empate: votos iguais", exact: true })).toBeAttached();
    await expectNoHorizontalScroll(page);
    await expectNoA11yViolations(page);
  });
}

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

  test("com um estado aberto, o estado focado por Tab ou setas fica à vista no mapa", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/app");
    await page.getByRole("button", { name: /^São Paulo: Lula/ }).focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("button", { name: "← Brasil" })).toBeVisible();

    /** O estado com o foco e se o centro dele está dentro do mapa; `null` com o foco fora dos estados. */
    const focused = () =>
      page.evaluate(() => {
        const el = document.activeElement;
        const uf = el?.getAttribute("data-uf");
        if (!el || !uf) return null;
        const map = el.closest("svg")!.getBoundingClientRect();
        const box = el.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return { uf, visible: x > map.left && x < map.right && y > map.top && y < map.bottom };
      });

    // o Tab passa só pelo estado aberto: dele, sai do mapa
    expect(await focused()).toEqual({ uf: "SP", visible: true });
    await page.keyboard.press("Tab");
    expect(await focused()).toBeNull();
    await page.keyboard.press("Shift+Tab");
    expect(await focused()).toEqual({ uf: "SP", visible: true });

    // as setas vão aos outros estados, e o mapa acompanha; a dica diz qual é, já que o painel segue em São Paulo
    for (const key of ["ArrowUp", "ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"]) {
      const before = await focused();
      await page.keyboard.press(key);
      const now = await focused();
      expect(now?.uf, key).not.toBe(before?.uf);
      expect(now?.visible, `${key} → ${now?.uf}`).toBe(true);
      await expect(page.getByRole("tooltip")).toHaveCount(now?.uf === "SP" ? 0 : 1);
    }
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
