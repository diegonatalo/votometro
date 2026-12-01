import { describe, expect, it } from "vitest";
import { latestDataDate, parseBrasiliaDateTime } from "@/lib/data-date";

describe("parseBrasiliaDateTime", () => {
  it("lê o formato pt-BR na hora de Brasília (UTC−3)", () => {
    expect(parseBrasiliaDateTime("26/10/2026, 19:25:01")?.toISOString()).toBe("2026-10-26T22:25:01.000Z");
  });

  it("aceita sem vírgula e sem segundos", () => {
    expect(parseBrasiliaDateTime("01/11/2026 08:05")?.toISOString()).toBe("2026-11-01T11:05:00.000Z");
  });

  it("devolve null para texto fora do formato ou data impossível", () => {
    expect(parseBrasiliaDateTime("—")).toBeNull();
    expect(parseBrasiliaDateTime("2026-10-26T19:25:01")).toBeNull();
    expect(parseBrasiliaDateTime("32/13/2026, 99:00:00")).toBeNull();
  });
});

describe("latestDataDate", () => {
  it("pega a mais recente e ignora as ilegíveis", () => {
    expect(latestDataDate(["26/10/2026, 19:25:01", "x", "26/11/2026, 13:09:42"])?.toISOString()).toBe("2026-11-26T16:09:42.000Z");
  });

  it("sem datas legíveis, devolve undefined", () => {
    expect(latestDataDate(["x"])).toBeUndefined();
  });
});
