import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { binIndex, colorForPctLula, cssVarForPctLula, legendBins, NEUTRAL_FILL, TIE_FILL, type ThemeName } from "@/lib/colors";

const themes: ThemeName[] = ["light", "dark"];

describe("binIndex", () => {
  it("separa as faixas em 55, 60 e 70%", () => {
    expect(binIndex(50)).toBe(0);
    expect(binIndex(54.99)).toBe(0);
    expect(binIndex(55)).toBe(1);
    expect(binIndex(60)).toBe(2);
    expect(binIndex(69.9)).toBe(2);
    expect(binIndex(70)).toBe(3);
    expect(binIndex(100)).toBe(3);
  });
});

describe("colorForPctLula", () => {
  it.each(themes)("a mesma margem dá a mesma faixa para os dois lados, em cores diferentes (tema %s)", (theme) => {
    const lula = colorForPctLula(65, theme);
    const flavio = colorForPctLula(35, theme);
    expect(lula).not.toBe(flavio);
    expect(legendBins(theme).find((b) => b.color === lula)?.label).toBe("60–70%");
    expect(legendBins(theme).find((b) => b.color === flavio)?.label).toBe("60–70%");
  });

  it.each(themes)("a cor fica igual dentro de uma faixa (tema %s)", (theme) => {
    expect(colorForPctLula(72, theme)).toBe(colorForPctLula(99, theme));
    expect(colorForPctLula(28, theme)).toBe(colorForPctLula(1, theme));
  });

  it("Lula é vermelho e Flávio é azul no tema claro", () => {
    const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const [lr, , lb] = rgb(colorForPctLula(80, "light"));
    const [fr, , fb] = rgb(colorForPctLula(20, "light"));
    expect(lr).toBeGreaterThan(lb);
    expect(fb).toBeGreaterThan(fr);
  });

  it.each(themes)("nenhuma faixa usa a cor neutra (tema %s)", (theme) => {
    expect(legendBins(theme).map((b) => b.color)).not.toContain(NEUTRAL_FILL[theme]);
  });
});

describe("empate", () => {
  it.each(themes)("votos iguais recebem a cor de empate, não a de um candidato (tema %s)", (theme) => {
    const pct = (1530 / (1530 + 1530)) * 100;
    expect(colorForPctLula(pct, theme)).toBe(TIE_FILL[theme]);
    expect(legendBins(theme).map((b) => b.color)).not.toContain(TIE_FILL[theme]);
    expect(TIE_FILL[theme]).not.toBe(NEUTRAL_FILL[theme]);
  });

  it.each(themes)("qualquer vantagem mínima sai do empate para a faixa mais fraca (tema %s)", (theme) => {
    const bins = legendBins(theme);
    expect(colorForPctLula(50.01, theme)).toBe(bins[3].color);
    expect(colorForPctLula(49.99, theme)).toBe(bins[4].color);
  });

  it("tem variável CSS própria", () => {
    expect(cssVarForPctLula(50)).toBe("var(--tie)");
    expect(cssVarForPctLula(50.01)).toBe("var(--l1)");
    expect(cssVarForPctLula(49.99)).toBe("var(--f1)");
  });
});

describe("legendBins", () => {
  it("vai de Lula forte a Flávio forte, com 4 faixas de cada lado", () => {
    const bins = legendBins("light");
    expect(bins).toHaveLength(8);
    expect(bins[0]).toMatchObject({ leader: "lula", label: "70% ou mais" });
    expect(bins[3]).toMatchObject({ leader: "lula", label: "50–55%" });
    expect(bins[4]).toMatchObject({ leader: "flavio", label: "50–55%" });
    expect(bins[7]).toMatchObject({ leader: "flavio", label: "70% ou mais" });
  });
});

describe("cssVarForPctLula", () => {
  it("aponta para a variável da faixa e do candidato à frente", () => {
    expect(cssVarForPctLula(52)).toBe("var(--l1)");
    expect(cssVarForPctLula(75.9)).toBe("var(--l4)");
    expect(cssVarForPctLula(46.15)).toBe("var(--f1)");
    expect(cssVarForPctLula(30.4)).toBe("var(--f3)");
  });
});

describe("contraste das áreas do mapa", () => {
  const CARD: Record<ThemeName, string> = { light: "#ffffff", dark: "#14171d" };
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };

  it.each(themes)("toda faixa e o empate têm 3:1 contra o cartão (tema %s)", (theme) => {
    for (const color of [...legendBins(theme).map((b) => b.color), TIE_FILL[theme]]) {
      expect(contrast(color, CARD[theme]), color).toBeGreaterThanOrEqual(3);
    }
  });

  it.each(themes)("faixas vizinhas do mesmo lado não se confundem (tema %s)", (theme) => {
    const colors = legendBins(theme).map((b) => b.color);
    for (const side of [colors.slice(0, 4), colors.slice(4)]) {
      for (let i = 0; i < 3; i++) expect(contrast(side[i]!, side[i + 1]!), side[i]).toBeGreaterThan(1.35);
    }
  });

  it("o globals.css usa as mesmas cores", () => {
    const css = readFileSync("app/globals.css", "utf8");
    const [light, dark] = [css.slice(css.indexOf(":root {"), css.indexOf(".dark {")), css.slice(css.indexOf(".dark {"))];
    for (const [theme, block] of [["light", light], ["dark", dark]] as const) {
      const [l4, l3, l2, l1, f1, f2, f3, f4] = legendBins(theme).map((b) => b.color);
      for (const [name, color] of Object.entries({ l1, l2, l3, l4, f1, f2, f3, f4, tie: TIE_FILL[theme] })) {
        expect(block, `${theme} --${name}`).toContain(`--${name}: ${color};`);
      }
      expect(block).toContain(`--surface: ${CARD[theme]};`);
    }
  });
});
