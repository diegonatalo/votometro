import { mkdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearRecordedSources, recordedSources, sha256 } from "@/scripts/lib/sources";
import { candidateSq, getJson, isJpeg, isRetryableStatus, parseUnit, pool, sourceMeta, toCount, toRound1, unitPath } from "@/scripts/lib/tse";

const raw = {
  dg: "07/11/2026",
  hg: "20:00:00",
  dt: "07/11/2026",
  ht: "19:55:00",
  carg: [
    {
      agr: [
        { par: [{ cand: [{ n: "13", vap: "600" }] }, { cand: [{ n: "22", vap: "400" }, { n: "12", vap: "50" }] }] },
      ],
    },
  ],
  s: { ts: "10", st: "9" },
  e: { te: "2000", c: "1100", a: "880", esni: "20" },
  v: { vb: "30", tvn: "20" },
};

describe("parseUnit", () => {
  it("lê os votos de Lula (13) e Flávio (22) pelo número de urna", () => {
    const { tally } = parseUnit(raw);
    expect(tally.lula).toBe(600);
    expect(tally.flavio).toBe(400);
  });

  it("lê brancos, nulos, aptos, comparecimento e seções", () => {
    expect(parseUnit(raw).tally).toMatchObject({
      blank: 30,
      nullVotes: 20,
      eligible: 2000,
      turnout: 1100,
      abstentions: 880,
      notInstalled: 20,
      sections: 10,
      countedSections: 9,
    });
  });

  it("junta data e hora de geração e de totalização", () => {
    const parsed = parseUnit(raw);
    expect(parsed.generation).toBe("07/11/2026 20:00:00");
    expect(parsed.counting).toBe("07/11/2026 19:55:00");
  });

  it("trata cargo ou candidato ausente como zero votos", () => {
    const { tally } = parseUnit({ ...raw, carg: [] });
    expect(tally.lula).toBe(0);
    expect(tally.flavio).toBe(0);
  });
});

describe("parseUnit: formato do arquivo", () => {
  it("recusa campo numérico renomeado, em vez de virar 0", () => {
    expect(() => parseUnit({ ...raw, v: { tvn: raw.v.tvn, brancos: "30" } })).toThrow(/v\.vb/);
  });

  it("recusa contagem que não é número inteiro não negativo", () => {
    expect(() => parseUnit({ ...raw, e: { ...raw.e, c: "1.100" } })).toThrow(/e\.c/);
    expect(() => parseUnit({ ...raw, e: { ...raw.e, te: "-5" } })).toThrow(/e\.te/);
    expect(() => parseUnit({ ...raw, s: { ...raw.s, ts: "" } })).toThrow(/s\.ts/);
  });

  it("recusa votos de candidato fora do formato", () => {
    const carg = [{ agr: [{ par: [{ cand: [{ n: "13", vap: "abc" }] }] }] }];
    expect(() => parseUnit({ ...raw, carg })).toThrow(/cand 13\.vap/);
  });

  it("recusa arquivo sem os blocos esperados", () => {
    expect(() => parseUnit(null)).toThrow(/não é um objeto/);
    expect(() => parseUnit({ ...raw, e: undefined })).toThrow(/"e" ausente/);
    expect(() => parseUnit({ ...raw, carg: "x" })).toThrow(/"carg" ausente/);
    expect(() => parseUnit({ ...raw, dg: undefined })).toThrow(/"dg" ausente/);
  });
});

describe("toCount", () => {
  it("converte strings de dígitos e números inteiros", () => {
    expect(toCount("0", "x")).toBe(0);
    expect(toCount("123456789", "x")).toBe(123456789);
    expect(toCount(42, "x")).toBe(42);
  });

  it("recusa ausente, vazio, NaN e fracionário, citando o campo", () => {
    for (const v of [undefined, null, "", "abc", "1e3", "2.5", 2.5, Number.NaN]) {
      expect(() => toCount(v, "campo.x")).toThrow(/campo\.x/);
    }
  });
});

describe("isRetryableStatus", () => {
  it("tenta de novo em 429 e 5xx", () => {
    for (const s of [429, 500, 502, 503, 504]) expect(isRetryableStatus(s)).toBe(true);
  });

  it("não tenta de novo nos demais 4xx", () => {
    for (const s of [400, 401, 403, 404, 410]) expect(isRetryableStatus(s)).toBe(false);
  });
});

describe("toRound1", () => {
  it("soma os demais candidatos em `others`", () => {
    const row = toRound1(parseUnit(raw));
    expect(row).toMatchObject({ lula: 600, flavio: 400, others: 50, blank: 30, nullVotes: 20 });
  });
});

describe("unitPath", () => {
  it("monta o caminho do arquivo de uma UF", () => {
    expect(unitPath("6258", "SP")).toBe("6258/dados/sp/sp-c0001-e006258-u.json");
  });

  it("inclui o município quando informado", () => {
    expect(unitPath("6258", "MG", "01120")).toBe("6258/dados/mg/mg01120-c0001-e006258-u.json");
  });
});

describe("pool", () => {
  it("processa tudo e mantém a ordem dos resultados", async () => {
    const result = await pool([1, 2, 3, 4, 5], 2, async (n) => n * 10);
    expect(result).toEqual([10, 20, 30, 40, 50]);
  });

  it("respeita o limite de tarefas simultâneas", async () => {
    let running = 0;
    let peak = 0;
    await pool(Array.from({ length: 8 }), 3, async () => {
      running++;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
    });
    expect(peak).toBe(3);
  });

  it("aceita lista vazia", async () => {
    expect(await pool([], 4, async () => 1)).toEqual([]);
  });
});

describe("sourceMeta", () => {
  it("usa a geração do arquivo nacional como referência, não a de um estado", () => {
    const national = parseUnit(raw);
    const acre = parseUnit({ ...raw, dg: "05/10/2026", hg: "12:51:40" });
    const meta = sourceMeta("TSE — Resultados (1º turno)", "https://x/br.json", national, "agora");
    expect(meta).toEqual({ source: "TSE — Resultados (1º turno)", url: "https://x/br.json", reference: "07/11/2026 20:00:00", generatedAt: "agora" });
    expect(meta.reference).not.toBe(acre.generation);
  });
});

describe("getJson", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("resposta 200 que não é JSON falha na hora, sem novas tentativas", async () => {
    const fetchMock = vi.fn(async () => new Response("<html>manutenção</html>", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getJson("x/y.json", { cache: false })).rejects.toThrow(/não é JSON em x\/y\.json/);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("devolve o JSON quando a resposta é válida", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"ok":1}', { status: 200 })));
    await expect(getJson("x/z.json", { cache: false })).resolves.toEqual({ ok: 1 });
  });

  describe("cache em disco", () => {
    // Arquivo de cache próprio do teste em .cache/tse (fora do git), apagado no fim.
    const rel = `vitest/cache-${process.pid}.json`;
    const cacheFile = `.cache/tse/${rel.replace(/\//g, "_")}`;
    const DAY = 24 * 60 * 60 * 1000;
    beforeEach(async () => {
      clearRecordedSources();
      await mkdir(".cache/tse", { recursive: true });
    });
    afterEach(async () => {
      clearRecordedSources();
      await rm(cacheFile, { force: true });
    });

    it("usa o cache dentro do prazo e registra o SHA-256 dos bytes lidos", async () => {
      const fetchMock = vi.fn(async () => new Response('{"v":"rede"}', { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(getJson(rel, { maxAgeMs: DAY })).resolves.toEqual({ v: "rede" });
      await expect(getJson(rel, { maxAgeMs: DAY })).resolves.toEqual({ v: "rede" });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(recordedSources()).toEqual([
        { kind: "tse-resultados", url: `https://resultados.tse.jus.br/oficial/ele2026/${rel}`, sha256: sha256('{"v":"rede"}'), bytes: 12 },
      ]);
    });

    it("cache vencido é baixado de novo, e o hash registrado é o do arquivo novo", async () => {
      await writeFile(cacheFile, '{"v":"velho"}');
      const old = new Date(Date.now() - 2 * DAY);
      await utimes(cacheFile, old, old);
      vi.stubGlobal("fetch", vi.fn(async () => new Response('{"v":"novo"}', { status: 200 })));
      await expect(getJson(rel, { maxAgeMs: DAY })).resolves.toEqual({ v: "novo" });
      expect(recordedSources()[0]?.sha256).toBe(sha256('{"v":"novo"}'));
      expect(Date.now() - (await stat(cacheFile)).mtimeMs).toBeLessThan(DAY);
    });

    it("prazo 0 ignora o cache", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response('{"v":1}', { status: 200 })));
      await getJson(rel, { maxAgeMs: DAY });
      const fetchMock = vi.fn(async () => new Response('{"v":2}', { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await expect(getJson(rel, { maxAgeMs: 0 })).resolves.toEqual({ v: 2 });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });
});

describe("candidateSq", () => {
  it("aceita só dígitos, para o nome do arquivo da foto não sair da pasta", () => {
    expect(candidateSq("280001234567")).toBe("280001234567");
    for (const bad of ["../../x", "12/34", "", "1".repeat(16), 123, null]) expect(() => candidateSq(bad)).toThrow(/sqcand inesperado/);
  });
});

describe("isJpeg", () => {
  it("confere os bytes mágicos FF D8 FF", () => {
    expect(isJpeg(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe(true);
    expect(isJpeg(new TextEncoder().encode("<html>"))).toBe(false);
    expect(isJpeg(new Uint8Array([0xff, 0xd8]))).toBe(false);
  });
});
