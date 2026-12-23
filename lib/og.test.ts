// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("node:fs", async (original) => {
  const fs = await original<typeof import("node:fs")>();
  const readFileSync = vi.fn(() => {
    throw new Error("ENOENT");
  });
  return { ...fs, readFileSync, default: { ...fs, readFileSync } };
});

describe("imagem de compartilhamento", () => {
  // As páginas carregam estes arquivos para montar os metadados; no servidor as fontes não existem.
  it("carrega sem ler as fontes do disco", async () => {
    await expect(import("@/app/opengraph-image")).resolves.toHaveProperty("alt");
    await expect(import("@/app/twitter-image")).resolves.toHaveProperty("alt");
  });

  it("lê as fontes ao desenhar a imagem", async () => {
    const { renderOg } = await import("./og");
    expect(() => renderOg()).toThrow("ENOENT");
  });
});
