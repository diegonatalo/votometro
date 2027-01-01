import { afterEach, describe, expect, it, vi } from "vitest";

describe("SITE_URL", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  const siteUrl = async (value: string) => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", value);
    vi.resetModules();
    return (await import("@/lib/site")).SITE_URL;
  };

  it("usa a variável do build, sem a barra final", async () => {
    expect(await siteUrl("https://exemplo.com/")).toBe("https://exemplo.com");
  });

  it("com a variável vazia, fica com o endereço padrão", async () => {
    expect(await siteUrl("")).toBe("https://votometrobr.vercel.app");
  });
});
