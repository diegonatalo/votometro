// @vitest-environment node
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  cacheMaxAgeMs,
  clearRecordedSources,
  DEFAULT_CACHE_MAX_AGE_DAYS,
  isCacheFresh,
  mergeSources,
  recordedSources,
  recordSource,
  recordSourceHash,
  sha256,
  sha256File,
  toSourcesFile,
} from "@/scripts/lib/sources";
import type { SourceFile } from "@/types";

const DAY = 24 * 60 * 60 * 1000;
/** SHA-256 de "abc" (vetor de teste do FIPS 180-2). */
const ABC = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

afterEach(() => clearRecordedSources());

describe("sha256", () => {
  it("calcula o SHA-256 em hexadecimal de texto e de bytes", () => {
    expect(sha256("abc")).toBe(ABC);
    expect(sha256(Buffer.from("abc"))).toBe(ABC);
  });

  it("sha256File lê o arquivo em partes e devolve o mesmo hash e o tamanho", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "sources-"));
    try {
      const file = path.join(dir, "a.bin");
      await writeFile(file, "abc");
      await expect(sha256File(file)).resolves.toEqual({ sha256: ABC, bytes: 3 });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("cacheMaxAgeMs", () => {
  it(`sem --cache-dias, o cache vale ${DEFAULT_CACHE_MAX_AGE_DAYS} dias`, () => {
    expect(cacheMaxAgeMs(["node", "x"])).toBe(DEFAULT_CACHE_MAX_AGE_DAYS * DAY);
  });

  it("lê --cache-dias, inclusive 0 e frações", () => {
    expect(cacheMaxAgeMs(["node", "x", "--cache-dias", "30"])).toBe(30 * DAY);
    expect(cacheMaxAgeMs(["node", "x", "--cache-dias", "0"])).toBe(0);
    expect(cacheMaxAgeMs(["node", "x", "--cache-dias", "0.5"])).toBe(DAY / 2);
  });

  it("valor ausente, negativo ou que não é número interrompe", () => {
    expect(() => cacheMaxAgeMs(["node", "x", "--cache-dias"])).toThrow(/--cache-dias/);
    expect(() => cacheMaxAgeMs(["node", "x", "--cache-dias", "-1"])).toThrow(/--cache-dias/);
    expect(() => cacheMaxAgeMs(["node", "x", "--cache-dias", "sete"])).toThrow(/--cache-dias/);
  });
});

describe("isCacheFresh", () => {
  const now = 1_000 * DAY;

  it("vale até o fim do prazo e vence depois dele", () => {
    expect(isCacheFresh(now - 7 * DAY, 7 * DAY, now)).toBe(true);
    expect(isCacheFresh(now - 7 * DAY - 1, 7 * DAY, now)).toBe(false);
  });

  it("prazo 0 nunca usa o cache", () => {
    expect(isCacheFresh(now, 0, now)).toBe(false);
  });
});

describe("registro de origens", () => {
  it("anota URL, tipo, hash e tamanho, em ordem de URL e sem repetir a mesma URL", () => {
    recordSource("tse-resultados", "https://b/x.json", "abc");
    recordSource("ibge-malha", "https://a/m.json", Buffer.from("ab"));
    recordSource("tse-resultados", "https://b/x.json", "abc");
    recordSourceHash("tse-boletim-de-urna", "https://c/bu.zip", { sha256: ABC, bytes: 3 });
    expect(recordedSources()).toEqual([
      { kind: "ibge-malha", url: "https://a/m.json", sha256: sha256("ab"), bytes: 2 },
      { kind: "tse-resultados", url: "https://b/x.json", sha256: ABC, bytes: 3 },
      { kind: "tse-boletim-de-urna", url: "https://c/bu.zip", sha256: ABC, bytes: 3 },
    ]);
  });

  it("toSourcesFile ordena por URL e guarda a data da ingestão", () => {
    const f = (url: string): SourceFile => ({ kind: "tse-resultados", url, sha256: ABC, bytes: 3 });
    expect(toSourcesFile([f("https://z"), f("https://a")], "agora")).toEqual({ generatedAt: "agora", files: [f("https://a"), f("https://z")] });
  });
});

describe("mergeSources", () => {
  const f = (kind: SourceFile["kind"], url: string, hash = ABC): SourceFile => ({ kind, url, sha256: hash, bytes: 3 });

  it("troca só os tipos refeitos e mantém os demais", () => {
    const previous = toSourcesFile(
      [f("tse-resultados", "https://r/br.json"), f("tse-boletim-de-urna", "https://bu/velho.zip"), f("tse-catalogo", "https://cat")],
      "antes",
    );
    const fresh = [f("tse-boletim-de-urna", "https://bu/novo.zip"), f("tse-catalogo", "https://cat", sha256("x"))];
    const merged = mergeSources(previous, fresh, ["tse-boletim-de-urna", "tse-catalogo"], "agora");
    expect(merged.generatedAt).toBe("agora");
    expect(merged.files.map((x) => x.url)).toEqual(["https://bu/novo.zip", "https://cat", "https://r/br.json"]);
    expect(merged.files.find((x) => x.url === "https://cat")?.sha256).toBe(sha256("x"));
  });

  it("um arquivo baixado de novo substitui o registro antigo da mesma URL", () => {
    const previous = toSourcesFile([f("tse-resultados", "https://r/cfg.json")], "antes");
    const merged = mergeSources(previous, [f("tse-resultados", "https://r/cfg.json", sha256("novo"))], [], "agora");
    expect(merged.files).toEqual([f("tse-resultados", "https://r/cfg.json", sha256("novo"))]);
  });
});
