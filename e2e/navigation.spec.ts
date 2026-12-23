import { expect, test } from "@playwright/test";
import { collectErrors, title, presetTheme } from "./fixtures";

const PAGES = [
  { path: "/", heading: /A apuração do 2º turno inteira/ },
  { path: "/app", heading: /Presidente, 2º turno/ },
];

for (const { path, heading } of PAGES) {
  test(`abre ${path} sem erros no console`, async ({ page }) => {
    const errors = collectErrors(page);
    await page.goto(path);
    await expect(title(page, heading)).toBeVisible();
    expect(errors).toEqual([]);
  });
}

// Para os robôs de prévia de link, o Next monta a página na hora, em vez de usar a do build.
for (const { path } of PAGES) {
  test(`a prévia do link de ${path} abre no WhatsApp`, async ({ request }) => {
    const response = await request.get(path, { headers: { "user-agent": "WhatsApp/2.23.20.0" } });
    expect(response.status()).toBe(200);
    expect(await response.text()).toContain('property="og:image"');
  });
}

test("o botão da landing abre o app", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Abrir o app" }).first().click();
  await expect(page).toHaveURL(/\/app$/);
  await expect(title(page, /Presidente, 2º turno/)).toBeVisible();
});

test("a landing mostra o print do app no tema escolhido", async ({ page }) => {
  await presetTheme(page, "dark");
  await page.goto("/");
  const preview = page.getByRole("img", { name: /Tela do app/ }).filter({ visible: true });
  await expect(preview).toHaveCount(1);
  await expect(preview).toHaveAttribute("src", /app-escuro/);
});

test("o tema escolhido continua depois de recarregar", async ({ page }) => {
  await page.goto("/app");
  const html = page.locator("html");
  const toDark = page.getByRole("button", { name: "Mudar para o tema escuro" });
  if (await toDark.isVisible()) await toDark.click();
  await expect(html).toHaveClass(/dark/);
  await page.reload();
  await expect(html).toHaveClass(/dark/);
  await page.getByRole("button", { name: "Mudar para o tema claro" }).click();
  await page.reload();
  await expect(html).not.toHaveClass(/dark/);
});

// sem conferir o console: o Chromium registra a própria resposta 404 como erro
test("a 404 avisa e leva de volta ao app", async ({ page }) => {
  await page.goto("/nao-existe");
  await expect(title(page, /Essa página não foi apurada/)).toBeVisible();
  await page.getByRole("link", { name: "Voltar ao resultado" }).click();
  await expect(page).toHaveURL(/\/app$/);
});

// Com cacheComponents a landing fica montada e escondida: o #conteudo e as âncoras se repetem no DOM.
test("o skip link e o menu de seções vão para a tela visível depois de navegar", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("main").getByRole("link", { name: "Abrir o app" }).first().click();
  await expect(title(page, /Presidente, 2º turno/)).toBeVisible();

  await page.getByRole("link", { name: "Pular para o conteúdo" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();

  await page.getByRole("navigation", { name: "Seções" }).getByRole("link", { name: "Estados" }).click();
  await expect(page).toHaveURL(/\/app#tabela$/);
  await expect(page.getByRole("region", { name: "Todos os estados" })).toBeInViewport();
});
