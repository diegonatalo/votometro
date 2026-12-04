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

describe("faixas mais fracas no tema claro", () => {
  const luminance = (hex: string) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const contrast = (a: string, b: string) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi! + 0.05) / (lo! + 0.05);
  };
  const weakest = legendBins("light").filter((b) => b.label === "50–55%").map((b) => b.color);

  it("se distinguem da cor de área sem votos e do fundo", () => {
    expect(weakest).toHaveLength(2);
    for (const color of weakest) {
      expect(contrast(color, NEUTRAL_FILL.light), color).toBeGreaterThan(1.15);
      expect(contrast(color, "#f6f5f1"), color).toBeGreaterThan(1.4);
    }
  });
});
