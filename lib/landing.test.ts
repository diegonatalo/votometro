import { describe, expect, it } from "vitest";
import { FAQ, HERO, HIGHLIGHTS, HOW } from "@/lib/landing";
import { APP_DESCRIPTION } from "@/lib/site";

describe("landing", () => {
  it("tem os textos principais preenchidos", () => {
    expect(HERO.title.length).toBeGreaterThan(0);
    expect(HERO.subtitle.length).toBeGreaterThan(0);
    expect(HOW.intro.length).toBeGreaterThan(0);
  });

  it("ao dizer quais seções fecharam depois do horário, cita a tolerância de 15 minutos do painel", () => {
    const highlight = HIGHLIGHTS.find((h) => h.title === "Seções fechadas depois das 17h")!;
    for (const text of [HERO.subtitle, highlight.text, APP_DESCRIPTION]) {
      expect(text).toContain("fecharam mais de 15 minutos depois");
    }
  });

  it("tem 3 passos em \"Como funciona\", todos com texto", () => {
    expect(HOW.steps).toHaveLength(3);
    for (const step of HOW.steps) expect(step.text.length).toBeGreaterThan(0);
  });

  it("tem de 3 a 4 destaques e de 3 a 5 perguntas, sem títulos repetidos", () => {
    expect(HIGHLIGHTS.length).toBeGreaterThanOrEqual(3);
    expect(HIGHLIGHTS.length).toBeLessThanOrEqual(4);
    expect(FAQ.length).toBeGreaterThanOrEqual(3);
    expect(FAQ.length).toBeLessThanOrEqual(5);
    for (const titles of [HIGHLIGHTS.map((h) => h.title), FAQ.map((f) => f.question)]) {
      expect(new Set(titles).size).toBe(titles.length);
    }
  });
});
