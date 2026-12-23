import { readFileSync } from "node:fs";
import type { Topology } from "topojson-specification";
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadStatesTopo } from "@/lib/data";
import { BASE, buildMuniShapes, buildStateShapes, featuresOf, makeProjection } from "@/lib/map-geo";
import { UFS } from "@/lib/meta";

const topo = loadStatesTopo();
const features = featuresOf(topo, "estados");

describe("featuresOf", () => {
  it("devolve uma feição para cada UF", () => {
    expect(features.map((f) => f.properties.id).sort()).toEqual(UFS.map((u) => u.uf).sort());
  });
});

describe("geometrias dos municípios", () => {
  it.each(UFS.map((u) => u.uf))("%s tem o objeto que o mapa lê, com municípios da UF", (uf) => {
    const muniTopo = JSON.parse(readFileSync(`public/data/geo/municipios-${uf}.topo.json`, "utf8")) as Topology;
    expect(Object.keys(muniTopo.objects)).toEqual(["municipios"]);
    const munis = featuresOf(muniTopo, "municipios");
    expect(munis.length).toBeGreaterThan(0);
    expect(munis.every((f) => f.properties.uf === uf)).toBe(true);
  });
});

describe("buildStateShapes", () => {
  const shapes = buildStateShapes(topo, makeProjection(features));

  it("gera um caminho SVG, limites e centróide para cada estado", () => {
    expect(shapes).toHaveLength(27);
    for (const shape of shapes) {
      expect(shape.d, shape.uf).toMatch(/^M/);
      expect(shape.bounds[1][0], shape.uf).toBeGreaterThan(shape.bounds[0][0]);
      expect(shape.bounds[1][1], shape.uf).toBeGreaterThan(shape.bounds[0][1]);
      expect(Number.isFinite(shape.centroid[0]) && Number.isFinite(shape.centroid[1]), shape.uf).toBe(true);
    }
  });

  it("o mapa cabe no quadrado de coordenadas base", () => {
    for (const shape of shapes) {
      expect(shape.bounds[0][0], shape.uf).toBeGreaterThanOrEqual(0);
      expect(shape.bounds[0][1], shape.uf).toBeGreaterThanOrEqual(0);
      expect(shape.bounds[1][0], shape.uf).toBeLessThanOrEqual(BASE);
      expect(shape.bounds[1][1], shape.uf).toBeLessThanOrEqual(BASE);
    }
  });

  it("o norte fica acima do sul: Roraima acima do Rio Grande do Sul", () => {
    const y = (uf: string) => shapes.find((s) => s.uf === uf)!.centroid[1];
    expect(y("RR")).toBeLessThan(y("RS"));
  });
});

describe("buildMuniShapes", () => {
  const projection = makeProjection(features);
  const states = new Map(buildStateShapes(topo, projection).map((s) => [s.uf, s]));
  const size = ([[x0, y0], [x1, y1]]: [[number, number], [number, number]]) => Math.max(x1 - x0, y1 - y0);
  const load = (uf: string) => {
    // o jsdom não tem Path2D
    vi.stubGlobal("Path2D", class {});
    return buildMuniShapes(JSON.parse(readFileSync(`public/data/geo/municipios-${uf}.topo.json`, "utf8")) as Topology, projection);
  };
  afterEach(() => vi.unstubAllGlobals());

  it.each(UFS.map((u) => u.uf))("%s: nenhum município é enquadrado muito maior que o estado", (uf) => {
    const limit = size(states.get(uf)!.bounds) * 1.1;
    expect(load(uf).filter((s) => !(size(s.focus) > 0 && size(s.focus) <= limit)).map((s) => s.ibge)).toEqual([]);
  });

  it("Vitória é enquadrada pela cidade, e os limites continuam incluindo a ilha distante", () => {
    const vitoria = load("ES").find((s) => s.ibge === "3205309")!;
    const [[x0, y0], [x1, y1]] = states.get("ES")!.bounds;
    const [[fx0, fy0], [fx1, fy1]] = vitoria.focus;
    expect(fx0 >= x0 && fy0 >= y0 && fx1 <= x1 && fy1 <= y1).toBe(true);
    expect(vitoria.bounds[1][0]).toBeGreaterThan(x1 + 100);
  });
});
