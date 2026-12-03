// @vitest-environment node
import { mkdtemp, readFile, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { download } from "./build-overtime";

/** Zip vazio válido: só o registro de fim do diretório central (22 bytes). */
const EMPTY_ZIP = Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)]);

let dir: string;
const fetchMock = vi.fn();

beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "bu-"));
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await rm(dir, { recursive: true, force: true });
});

describe("download (cache dos BUs)", () => {
  it("reaproveita o zip em cache quando ele abre", async () => {
    const dest = path.join(dir, "ac.zip");
    await writeFile(dest, EMPTY_ZIP);
    await download("https://x/ac.zip", dest);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("zip em cache vencido (mais velho que o prazo) é baixado de novo", async () => {
    const dest = path.join(dir, "ac.zip");
    await writeFile(dest, EMPTY_ZIP);
    const old = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
    await utimes(dest, old, old);
    fetchMock.mockResolvedValue(new Response(EMPTY_ZIP, { status: 200 }));
    await download("https://x/ac.zip", dest, 7 * 24 * 60 * 60 * 1000);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(Date.now() - (await stat(dest)).mtimeMs).toBeLessThan(60_000);
  });

  it("prazo 0 ignora o zip em cache", async () => {
    const dest = path.join(dir, "ac.zip");
    await writeFile(dest, EMPTY_ZIP);
    fetchMock.mockResolvedValue(new Response(EMPTY_ZIP, { status: 200 }));
    await download("https://x/ac.zip", dest, 0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("zip truncado no cache é baixado de novo", async () => {
    const dest = path.join(dir, "ac.zip");
    await writeFile(dest, Buffer.from("PK\x03\x04 truncado"));
    fetchMock.mockResolvedValue(new Response(EMPTY_ZIP, { status: 200 }));
    await download("https://x/ac.zip", dest);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(await readFile(dest)).toEqual(EMPTY_ZIP);
  });

  it("download que não é zip falha e não deixa nada no cache", async () => {
    const dest = path.join(dir, "ac.zip");
    fetchMock.mockResolvedValue(new Response("<html>erro</html>", { status: 200 }));
    await expect(download("https://x/ac.zip", dest)).rejects.toThrow(/não é um zip legível/);
    await expect(stat(dest)).rejects.toThrow();
    await expect(stat(`${dest}.tmp`)).rejects.toThrow();
  });

  it("download menor que o content-length falha sem gravar", async () => {
    const dest = path.join(dir, "ac.zip");
    fetchMock.mockResolvedValue(new Response(EMPTY_ZIP, { status: 200, headers: { "content-length": "999" } }));
    await expect(download("https://x/ac.zip", dest)).rejects.toThrow(/incompleto/);
    await expect(stat(dest)).rejects.toThrow();
  });
});
