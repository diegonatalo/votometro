"use client";

import { interpolateZoom } from "d3-interpolate";
import { select } from "d3-selection";
import { pointer } from "d3-selection";
import { zoom as d3zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from "d3-zoom";
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as RPointerEvent} from "react";
import type { Topology } from "topojson-specification";
import { colorForPctLula, NEUTRAL_FILL } from "@/lib/colors";
import { closeCall } from "@/lib/close-call";
import { fmtInt, fmtPct } from "@/lib/format";
import { BASE, buildMuniShapes, buildStateShapes, GridIndex, makeProjection, featuresOf, type MuniShape, type StateShape } from "@/lib/map-geo";
import { validPct } from "@/lib/stats";
import { fromIndexRow } from "@/lib/municipality-index";
import { tallyFromTuple, type State, type Municipality, type MunicipalitiesFile, type MunicipalityIndexFile, type MunicipalityName, type SourceMeta, type Tally } from "@/types";
import type { Candidate } from "@/types";
import { InPageLink } from "@/components/skip-link";
import { SourceNote } from "@/components/source-note";
import { Legend, useThemeName } from "./legend";
import { MapPanel, type PanelEntity } from "./map-panel";
import { MunicipalitySearch } from "./municipality-search";
import { Tooltip, type TooltipInfo } from "./tooltip";

type Sel = { uf: string | null; ibge: string | null };
type Hover = { kind: "uf" | "mun"; id: string; x: number; y: number };

type MuniBundle = {
  shapes: MuniShape[];
  index: GridIndex;
  list: Municipality[];
  byIbge: Map<string, Municipality>;
  byUf: Map<string, Municipality[]>;
  shapeIdx: Map<string, number>;
  meta: SourceMeta;
};

type Props = {
  states: State[];
  topo: Topology;
  national: Tally;
  meta: SourceMeta;
  candidates: Candidate[];
};

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const reducedMotion = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const BrazilMap = ({ states, topo, national, meta, candidates }: Props) => {
  const theme = useThemeName();
  const [sel, setSel] = useState<Sel>({ uf: null, ibge: null });
  const [hover, setHover] = useState<Hover | null>(null);
  /** UFs cuja última carga dos municípios falhou. */
  const [failedUfs, setFailedUfs] = useState<Record<string, boolean>>({});
  const [byUf, setByUf] = useState<Record<string, MuniBundle>>({});
  const [searchList, setSearchList] = useState<MunicipalityName[] | null>(null);
  const [searchFailed, setSearchFailed] = useState(false);
  const searchLoading = useRef(false);
  const [size, setSize] = useState({ w: 800, h: 800 });
  const [announce, setAnnounce] = useState("");

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const gRef = useRef<SVGGElement>(null);
  const tRef = useRef<ZoomTransform>(zoomIdentity);
  /** Para onde a animação em curso leva o mapa; `null` com o mapa parado. */
  const goalRef = useRef<ZoomTransform | null>(null);
  const zoomRef = useRef<ZoomBehavior<SVGSVGElement, unknown> | null>(null);
  const rafDraw = useRef(0);
  const rafAnim = useRef(0);
  const interacting = useRef(false);
  const interactTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeWheel = useRef(false);
  const colorsRef = useRef<string[]>([]);
  /** Instantâneo do último desenho completo, reaproveitado durante pan/zoom para manter 60 fps. */
  const snap = useRef<{ cv: HTMLCanvasElement; t: ZoomTransform; key: string; w: number; h: number } | null>(null);
  const bundle: MuniBundle | null = sel.uf ? byUf[sel.uf] ?? null : null;
  const byUfRef = useRef(byUf);
  const inflight = useRef(new Map<string, Promise<MuniBundle | null>>());
  const live = useRef({ sel, hover, theme, bundle });
  const sizeRef = useRef(size);

  // guarda os valores mais recentes para o desenho e os handlers lerem sem re-renderizar;
  // vem antes dos demais efeitos para já estar atualizado quando eles rodarem
  useEffect(() => {
    byUfRef.current = byUf;
    live.current = { sel, hover, theme, bundle };
    sizeRef.current = size;
  });

  // ---------- geometria dos estados ----------
  const projection = useMemo(() => makeProjection(featuresOf(topo, "estados")), [topo]);
  const stateShapes = useMemo(() => buildStateShapes(topo, projection), [topo, projection]);
  const stateByUf = useMemo(() => new Map(states.map((e) => [e.uf, e])), [states]);

  // ---------- carga dos municípios (sob demanda) ----------
  /** Carrega geometria e resultados dos municípios de uma UF. */
  const loadMunis = useCallback(
    (target: string): Promise<MuniBundle | null> => {
      const have = byUfRef.current[target];
      if (have) return Promise.resolve(have);
      const running = inflight.current.get(target);
      if (running) return running;
      setFailedUfs((prev) => ({ ...prev, [target]: false }));
      const suffix = `-${target}`;
      const p = (async () => {
        try {
          const [topoRes, dataRes] = await Promise.all([fetch(`/data/geo/municipios${suffix}.topo.json`), fetch(`/data/municipios${suffix}.json`)]);
          if (!topoRes.ok || !dataRes.ok) throw new Error("HTTP");
          const [mtopo, mfile] = (await Promise.all([topoRes.json(), dataRes.json()])) as [Topology, MunicipalitiesFile];
          await new Promise((r) => setTimeout(r, 0));
          const shapes = buildMuniShapes(mtopo, projection);
          const list = mfile.rows.map(tallyFromTuple);
          const byIbge = new Map(list.map((m) => [m.ibge, m]));
          const byUf = new Map<string, Municipality[]>();
          for (const m of list) (byUf.get(m.uf) ?? byUf.set(m.uf, []).get(m.uf)!).push(m);
          const shapeIdx = new Map(shapes.map((sh, i) => [sh.ibge, i]));
          const nb: MuniBundle = { shapes, index: new GridIndex(shapes), list, byIbge, byUf, shapeIdx, meta: mfile.meta };
          setByUf((prev) => ({ ...prev, [target]: nb }));
          return nb;
        } catch {
          setFailedUfs((prev) => ({ ...prev, [target]: true }));
          return null;
        } finally {
          inflight.current.delete(target);
        }
      })();
      inflight.current.set(target, p);
      return p;
    },
    [projection],
  );

  /** Nomes de todos os municípios para a busca (índice leve: código IBGE, nome e UF, sem números nem geometria). */
  const loadSearchList = useCallback(async () => {
    if (searchList || searchLoading.current) return;
    searchLoading.current = true;
    setSearchFailed(false);
    try {
      const res = await fetch("/data/municipios-index.json");
      if (!res.ok) throw new Error("HTTP");
      const f = (await res.json()) as MunicipalityIndexFile;
      setSearchList(f.rows.map(fromIndexRow));
    } catch {
      setSearchFailed(true);
    } finally {
      searchLoading.current = false;
    }
  }, [searchList]);

  // ---------- desenho do canvas ----------
  const draw = useCallback(() => {
    rafDraw.current = 0;
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (!c || !ctx) return;
    const { w, h } = sizeRef.current;
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.round(w * dpr);
    const ch = Math.round(h * dpr);
    if (c.width !== cw || c.height !== ch) {
      c.width = cw;
      c.height = ch;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, c.width, c.height);
    const L = live.current;
    const b = L.bundle;
    if (!b || !L.sel.uf) { snap.current = null; return; }
    const key = `${L.sel.uf}|${L.theme}|${cw}x${ch}`;
    const sn = snap.current;
    if (interacting.current && sn && sn.key === key) {
      const sc = Math.min(w, h) / BASE;
      const T0 = sn.t, T1 = tRef.current;
      const r = T1.k / T0.k;
      const fx0 = (w - BASE * sc) / 2, fy0 = (h - BASE * sc) / 2;
      ctx.setTransform(r, 0, 0, r, dpr * (fx0 * (1 - r) + sc * (T1.x - r * T0.x)), dpr * (fy0 * (1 - r) + sc * (T1.y - r * T0.y)));
      ctx.drawImage(sn.cv, 0, 0);
      return;
    }

    const s = Math.min(w, h) / BASE;
    const fx = (w - BASE * s) / 2;
    const fy = (h - BASE * s) / 2;
    const T = tRef.current;
    const k = s * T.k;
    ctx.setTransform(dpr * k, 0, 0, dpr * k, dpr * (fx + s * T.x), dpr * (fy + s * T.y));
    const x0 = -T.x / T.k, y0 = -T.y / T.k, x1 = (BASE - T.x) / T.k, y1 = (BASE - T.y) / T.k;
    const selUf = L.sel.uf;
    const onlySel = !!selUf;
    const strokeOn = !interacting.current && T.k > 1.5;
    ctx.lineJoin = "round";
    ctx.lineWidth = (T.k < 4 ? 0.5 : 0.8) / k;
    ctx.strokeStyle = L.theme === "dark" ? "rgba(20,23,29,0.65)" : "rgba(255,255,255,0.8)";
    const colors = colorsRef.current;
    const shapes = b.shapes;
    for (let i = 0; i < shapes.length; i++) {
      const sh = shapes[i] as MuniShape;
      if (onlySel && sh.uf !== selUf) continue;
      const bb = sh.bounds;
      if (bb[1][0] < x0 || bb[0][0] > x1 || bb[1][1] < y0 || bb[0][1] > y1) continue;
      ctx.fillStyle = colors[i] ?? "#888";
      ctx.fill(sh.path);
      if (strokeOn) ctx.stroke(sh.path);
    }
    if (!interacting.current) {
      let cv = sn?.cv;
      if (!cv || cv.width !== c.width || cv.height !== c.height) {
        cv = document.createElement("canvas");
        cv.width = c.width;
        cv.height = c.height;
      }
      const cx2 = cv.getContext("2d");
      if (cx2) {
        cx2.setTransform(1, 0, 0, 1, 0, 0);
        cx2.clearRect(0, 0, cv.width, cv.height);
        cx2.drawImage(c, 0, 0);
        snap.current = { cv, t: T, key, w, h };
      }
    }
    ctx.strokeStyle = L.theme === "dark" ? "#f1f0ec" : "#111318";
    for (const id of [L.hover?.kind === "mun" ? L.hover.id : null, L.sel.ibge]) {
      const idx = id ? b.shapeIdx.get(id) : undefined;
      if (idx === undefined) continue;
      ctx.lineWidth = (id === L.sel.ibge ? 2.4 : 1.6) / k;
      ctx.stroke((shapes[idx] as MuniShape).path);
    }
  }, []);

  const scheduleDraw = useCallback(() => {
    if (!rafDraw.current) rafDraw.current = requestAnimationFrame(draw);
  }, [draw]);

  useEffect(scheduleDraw, [sel, hover, bundle, size, theme, scheduleDraw]);

  // cores dos municípios por tema
  useEffect(() => {
    if (!bundle) return;
    snap.current = null;
    colorsRef.current = bundle.shapes.map((s) => {
      const m = bundle.byIbge.get(s.ibge);
      return m && m.lula + m.flavio > 0 ? colorForPctLula(validPct(m).lula, theme) : NEUTRAL_FILL[theme];
    });
    scheduleDraw();
  }, [bundle, theme, scheduleDraw]);

  // ---------- zoom / pan ----------
  const applyTransform = useCallback(() => {
    const T = tRef.current;
    gRef.current?.setAttribute("transform", `translate(${T.x} ${T.y}) scale(${T.k})`);
    if (svgRef.current) svgRef.current.style.touchAction = T.k > 1 ? "none" : "pan-y";
    scheduleDraw();
  }, [scheduleDraw]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const z = d3zoom<SVGSVGElement, unknown>()
      .scaleExtent([1, 80])
      .extent([[0, 0], [BASE, BASE]])
      .translateExtent([[0, 0], [BASE, BASE]])
      .filter((ev: Event) => {
        if (ev.type === "wheel") return (ev as WheelEvent).ctrlKey || (ev as WheelEvent).metaKey || activeWheel.current;
        if (ev.type === "dblclick") return true;
        const te = ev as TouchEvent;
        if (te.touches) return te.touches.length >= 2 || tRef.current.k > 1;
        return !(ev as MouseEvent).button;
      })
      .on("start", () => {
        interacting.current = true;
        setHover(null);
      })
      .on("zoom", (ev: { transform: ZoomTransform }) => {
        tRef.current = ev.transform;
        applyTransform();
      })
      .on("end", () => {
        if (interactTimer.current) clearTimeout(interactTimer.current);
        interactTimer.current = setTimeout(() => {
          interacting.current = false;
          scheduleDraw();
        }, 140);
      });
    zoomRef.current = z;
    select(svg).call(z).on("dblclick.zoom", null);
    return () => {
      select(svg).on(".zoom", null);
    };
  }, [applyTransform, scheduleDraw]);

  const animateTo = useCallback(
    (target: { k: number; x: number; y: number }, onEnd?: () => void) => {
      const svg = svgRef.current;
      const z = zoomRef.current;
      if (!svg || !z) return;
      cancelAnimationFrame(rafAnim.current);
      const sel0 = select(svg);
      const to = zoomIdentity.translate(target.x, target.y).scale(target.k);
      if (reducedMotion()) {
        goalRef.current = null;
        sel0.call(z.transform, to);
        onEnd?.();
        return;
      }
      goalRef.current = to;
      const f = tRef.current;
      const a: [number, number, number] = [(BASE / 2 - f.x) / f.k, (BASE / 2 - f.y) / f.k, BASE / f.k];
      const bv: [number, number, number] = [(BASE / 2 - target.x) / target.k, (BASE / 2 - target.y) / target.k, BASE / target.k];
      const i = interpolateZoom(a, bv);
      const dur = clamp(i.duration * 0.55, 350, 900);
      const t0 = performance.now();
      const tick = (now: number) => {
        const p = clamp((now - t0) / dur, 0, 1);
        const e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
        const [cx, cy, w] = i(e);
        const kk = BASE / w;
        sel0.call(z.transform, zoomIdentity.translate(BASE / 2 - cx * kk, BASE / 2 - cy * kk).scale(kk));
        if (p < 1) rafAnim.current = requestAnimationFrame(tick);
        else {
          goalRef.current = null;
          onEnd?.();
        }
      };
      rafAnim.current = requestAnimationFrame(tick);
    },
    [],
  );

  const fitBounds = (b: [[number, number], [number, number]], fill: number) => {
    const dx = b[1][0] - b[0][0];
    const dy = b[1][1] - b[0][1];
    const k = clamp((fill * BASE) / Math.max(dx, dy, 1), 1, 70);
    return { k, x: BASE / 2 - (k * (b[0][0] + b[1][0])) / 2, y: BASE / 2 - (k * (b[0][1] + b[1][1])) / 2 };
  };

  const zoomBy = (factor: number) => {
    const T = tRef.current;
    const k = clamp(T.k * factor, 1, 80);
    const cx = (BASE / 2 - T.x) / T.k;
    const cy = (BASE / 2 - T.y) / T.k;
    animateTo({ k, x: BASE / 2 - cx * k, y: BASE / 2 - cy * k });
  };

  // ---------- seleção ----------
  const selectUf = useCallback(
    (uf: string) => {
      const shape = stateShapes.find((s) => s.uf === uf);
      if (!shape) return;
      setSel({ uf, ibge: null });
      setHover(null);
      animateTo(fitBounds(shape.bounds, 0.88));
      void loadMunis(uf);
      setAnnounce(`${stateByUf.get(uf)?.name ?? uf} selecionado.`);
    },
    [animateTo, stateByUf, loadMunis, stateShapes],
  );

  const selectMuni = useCallback(
    (m: MunicipalityName) => {
      setSel({ uf: m.uf, ibge: m.ibge });
      setHover(null);
      const us = stateShapes.find((x) => x.uf === m.uf);
      if (us) animateTo(fitBounds(us.bounds, 0.88));
      void loadMunis(m.uf).then((b) => {
        const idx = b?.shapeIdx.get(m.ibge);
        const shape = idx !== undefined ? b?.shapes[idx] : undefined;
        if (live.current.sel.ibge !== m.ibge) return;
        if (shape) animateTo(fitBounds(shape.focus, 0.22));
        // o resultado muda no painel, longe do foco de quem veio da busca
        const tally = b?.byIbge.get(m.ibge);
        if (!tally) return;
        const p = validPct(tally);
        const close = closeCall(tally, 2);
        setAnnounce(`${m.name}, ${m.uf} selecionado. Lula ${fmtPct(p.lula)}, Flávio Bolsonaro ${fmtPct(p.flavio)} dos votos válidos.${close ? ` ${close}.` : ""}`);
      });
      setAnnounce(`${m.name}, ${m.uf} selecionado.`);
    },
    [animateTo, loadMunis, stateShapes],
  );

  const reset = useCallback(() => {
    setSel({ uf: null, ibge: null });
    setHover(null);
    animateTo({ k: 1, x: 0, y: 0 });
    setAnnounce("Mostrando o Brasil.");
  }, [animateTo]);

  // "← Brasil" do painel some com a volta ao Brasil: o foco vai para o estado que estava aberto,
  // no mapa, e o teclado segue das setas dali (sem isso ele cairia no <body>).
  const backFromPanel = useCallback(() => {
    const uf = live.current.sel.uf;
    reset();
    if (uf) svgRef.current?.querySelector<SVGPathElement>(`[data-uf="${uf}"]`)?.focus();
  }, [reset]);

  // O aviso some com a nova tentativa, e o botão com ele: o foco vai para o estado aberto, no mapa.
  const retryMunis = useCallback(() => {
    const uf = live.current.sel.uf;
    if (!uf) return;
    void loadMunis(uf);
    svgRef.current?.querySelector<SVGPathElement>(`[data-uf="${uf}"]`)?.focus({ preventScroll: true });
  }, [loadMunis]);

  const backToUf = useCallback(() => {
    const uf = live.current.sel.uf;
    if (uf) selectUf(uf);
  }, [selectUf]);

  // ---------- tamanho ----------
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setSize({ w: Math.max(1, e.contentRect.width), h: Math.max(1, e.contentRect.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // ---------- ponteiro ----------
  const munisActive = !!bundle && !!sel.uf;

  const pickAt = (e: RPointerEvent<SVGSVGElement>): Hover | null => {
    const rect = containerRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const L = live.current;
    if (L.bundle && svgRef.current && L.sel.uf) {
      const [px, py] = pointer(e.nativeEvent, svgRef.current);
      const T = tRef.current;
      const onlyUf = L.sel.uf;
      const i = L.bundle.index.find((px - T.x) / T.k, (py - T.y) / T.k, (s) => !onlyUf || s.uf === onlyUf);
      const s = i >= 0 ? L.bundle.shapes[i] : undefined;
      if (s) return { kind: "mun", id: s.ibge, x, y };
    }
    const el = (e.target as Element).closest?.("[data-uf]");
    const uf = el?.getAttribute("data-uf");
    return uf ? { kind: "uf", id: uf, x, y } : null;
  };

  const onPointerMove = (e: RPointerEvent<SVGSVGElement>) => {
    if (e.pointerType === "touch" || interacting.current) return;
    const h = pickAt(e);
    setHover((prev) => (!h ? (prev ? null : prev) : prev && prev.id === h.id && prev.kind === h.kind && Math.abs(prev.x - h.x) + Math.abs(prev.y - h.y) < 2 ? prev : h));
  };

  const onClick = (e: RPointerEvent<SVGSVGElement>) => {
    const h = pickAt(e as RPointerEvent<SVGSVGElement>);
    if (!h) return;
    if (h.kind === "uf") selectUf(h.id);
    else {
      const m = live.current.bundle?.byIbge.get(h.id);
      if (m) selectMuni(m);
    }
  };

  /**
   * O foco do teclado nunca fica num estado fora da vista: o mapa vai até ele. O estado aberto só precisa
   * cruzar a vista, para voltar a ele não desfazer a aproximação num município. A dica diz qual é o estado
   * quando o painel mostra outro lugar.
   */
  const onStateFocus = (el: SVGPathElement, s: StateShape) => {
    const isOpen = sel.uf === s.uf;
    const showTip = () => {
      const sv = svgRef.current?.getBoundingClientRect();
      if (!sv || isOpen || document.activeElement !== el) return;
      const sc = Math.min(sv.width, sv.height) / BASE;
      const T = tRef.current;
      setHover({ kind: "uf", id: s.uf, x: (s.centroid[0] * T.k + T.x) * sc + (sv.width - BASE * sc) / 2, y: (s.centroid[1] * T.k + T.y) * sc });
    };
    const T = goalRef.current ?? tRef.current;
    const [[x0, y0], [x1, y1]] = isOpen ? s.bounds : [s.centroid, s.centroid];
    const inView = x1 * T.k + T.x > 0 && x0 * T.k + T.x < BASE && y1 * T.k + T.y > 0 && y0 * T.k + T.y < BASE;
    // o clique também foca, mas num estado que a pessoa já está vendo
    if (!inView && el.matches(":focus-visible")) animateTo(fitBounds(s.bounds, 0.88), showTip);
    else showTip();
  };

  const onStateKey = (e: KeyboardEvent<SVGPathElement>, uf: string) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      selectUf(uf);
      return;
    }
    const dir: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dir[e.key];
    if (!d) return;
    e.preventDefault();
    const cur = stateShapes.find((s) => s.uf === uf);
    if (!cur) return;
    let best: { uf: string; score: number } | null = null;
    for (const s of stateShapes) {
      if (s.uf === uf) continue;
      const vx = s.centroid[0] - cur.centroid[0];
      const vy = s.centroid[1] - cur.centroid[1];
      const along = vx * d[0] + vy * d[1];
      if (along <= 0) continue;
      const across = Math.abs(vx * d[1] - vy * d[0]);
      const score = along + across * 1.6;
      if (!best || score < best.score) best = { uf: s.uf, score };
    }
    if (best) svgRef.current?.querySelector<SVGPathElement>(`[data-uf="${best.uf}"]`)?.focus();
  };

  // ---------- derivados ----------
  const entity: PanelEntity = useMemo(() => {
    if (sel.ibge && bundle?.byIbge.get(sel.ibge)) {
      const m = bundle.byIbge.get(sel.ibge) as Municipality;
      return { kind: "mun", name: m.name, subtitle: stateByUf.get(m.uf)?.name, tally: m };
    }
    if (sel.uf && stateByUf.get(sel.uf)) {
      const e = stateByUf.get(sel.uf) as State;
      return { kind: "uf", name: e.name, subtitle: `Região ${({ N: "Norte", NE: "Nordeste", CO: "Centro-Oeste", SE: "Sudeste", S: "Sul" } as const)[e.region]}`, tally: e };
    }
    return { kind: "br", name: "Brasil", subtitle: "Todo o país, com o exterior", tally: national };
  }, [sel, bundle, stateByUf, national]);

  const tip: TooltipInfo | null = useMemo(() => {
    if (!hover) return null;
    if (hover.kind === "mun") {
      const m = bundle?.byIbge.get(hover.id);
      return m ? { name: m.name, detail: stateByUf.get(m.uf)?.name, tally: m, x: hover.x, y: hover.y } : null;
    }
    const e = stateByUf.get(hover.id);
    return e ? { name: e.name, detail: "Estado", tally: e, x: hover.x, y: hover.y } : null;
  }, [hover, bundle, stateByUf]);

  const munisFailed = !!sel.uf && !bundle && !!failedUfs[sel.uf];
  const loadingMunis = !!sel.uf && !bundle && !munisFailed;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <MunicipalitySearch municipalities={searchList} failed={searchFailed} onWake={() => void loadSearchList()} onPick={selectMuni} />
        <InPageLink href="#tabela" className="ml-auto rounded-full border border-line bg-surface px-4 py-2.5 text-sm font-semibold hover:bg-surface-2">Ver como tabela</InPageLink>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0">
          {(
            <>
              <div
                ref={containerRef}
                className="card relative mx-auto aspect-square w-full max-w-[860px] overflow-hidden"
                onPointerLeave={() => { activeWheel.current = false; setHover(null); }}
                onPointerDown={() => { activeWheel.current = true; }}
                onKeyDown={(e) => { if (e.key === "Escape") reset(); }}
              >
                <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
                <svg
                  ref={svgRef}
                  viewBox={`0 0 ${BASE} ${BASE}`}
                  className="absolute inset-0 h-full w-full cursor-grab active:cursor-grabbing"
                  style={{ touchAction: "pan-y" }}
                  role="group"
                  aria-label="Mapa do Brasil com o resultado do 2º turno. Use Tab e as setas para percorrer os estados, Enter para abrir e Esc para voltar ao Brasil."
                  onPointerMove={onPointerMove}
                  onClick={onClick}
                >
                  <g ref={gRef}>
                    {stateShapes.map((s) => {
                      const e = stateByUf.get(s.uf);
                      const p = e ? validPct(e) : { lula: 50, flavio: 50 };
                      const selected = sel.uf === s.uf;
                      const hideFill = selected && munisActive;
                      const dim = !!sel.uf && !selected;
                      return (
                        <path
                          key={s.uf}
                          d={s.d}
                          data-uf={s.uf}
                          className="map-state outline-offset-0"
                          // com um estado aberto, o Tab para só nele; as setas vão aos outros
                          tabIndex={!sel.uf || selected ? 0 : -1}
                          role="button"
                          aria-current={selected}
                          aria-label={e ? `${e.name}: Lula ${fmtPct(p.lula)}, Flávio Bolsonaro ${fmtPct(p.flavio)}` : s.uf}
                          onKeyDown={(ev) => onStateKey(ev, s.uf)}
                          onFocus={(ev) => onStateFocus(ev.currentTarget, s)}
                          onBlur={() => setHover(null)}
                          fill={hideFill ? "none" : colorForPctLula(p.lula, theme)}
                          fillOpacity={dim ? 0.32 : 1}
                          stroke="var(--surface)"
                                          strokeWidth={1.2}
                          vectorEffect="non-scaling-stroke"
                          pointerEvents={hideFill ? "none" : "all"}
                          style={{ cursor: "pointer" }}
                        />
                      );
                    })}
                  </g>
                </svg>
                <Tooltip info={tip} width={size.w} height={size.h} />

                {loadingMunis ? (
                  <div className="absolute inset-0 z-10 flex items-center justify-center bg-surface/70" role="status">
                    <div className="skeleton h-2 w-40" />
                    <span className="sr-only">Carregando municípios…</span>
                  </div>
                ) : null}
                {munisFailed ? (
                  <div className="absolute inset-x-3 bottom-3 z-10 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3 text-sm shadow-[var(--shadow)]" role="alert">
                    <span>Não foi possível carregar os municípios.</span>
                    <button type="button" onClick={retryMunis} className="rounded-full bg-inv px-4 py-2 font-semibold text-inv-ink hover:opacity-90">
                      Tentar de novo
                    </button>
                  </div>
                ) : null}

                <div className="absolute right-3 bottom-3 z-10 flex flex-col gap-1.5">
                  <button type="button" aria-label="Aproximar" onClick={() => zoomBy(1.7)} className="h-11 w-11 cursor-pointer rounded-2xl border border-line bg-surface text-xl hover:bg-surface-2">+</button>
                  <button type="button" aria-label="Afastar" onClick={() => zoomBy(1 / 1.7)} className="h-11 w-11 cursor-pointer rounded-2xl border border-line bg-surface text-xl hover:bg-surface-2">−</button>
                  <button type="button" aria-label="Voltar ao Brasil" onClick={reset} className="inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-2xl border border-line bg-surface hover:bg-surface-2">
                    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-none stroke-current stroke-2 [stroke-linecap:round] [stroke-linejoin:round]" aria-hidden="true"><path d="M4 11 12 4l8 7M6 9.5V20h12V9.5" /></svg>
                  </button>
                </div>
              </div>
              <div className="mx-auto mt-4 flex max-w-[860px] flex-wrap items-end justify-between gap-4">
                <Legend />
                <p className="max-w-xs text-xs text-ink-3">Arraste para mover; use + e − ou Ctrl + rolagem para ampliar. Depois de clicar no mapa, a rolagem sozinha também amplia, até o ponteiro sair dele.</p>
              </div>
              <p className="sr-only" aria-live="polite">{announce}</p>
            </>
          )}
          <SourceNote meta={meta} extra={bundle ? `${fmtInt(bundle.list.length)} municípios com resultado; ${fmtInt(bundle.shapes.length)} desenhados no mapa` : "municípios sob demanda"} />
        </div>

        <MapPanel
          entity={entity}
          uf={sel.uf ?? undefined}
          candidates={candidates}
          municipalities={sel.uf ? bundle?.byUf.get(sel.uf) ?? null : null}
          munisLoading={!bundle && !munisFailed}
          munisFailed={munisFailed}
          selectedIbge={sel.ibge ?? undefined}
          onBack={backFromPanel}
          onBackToUf={sel.uf ? backToUf : undefined}
          onPickMuni={selectMuni}
        />
      </div>
    </div>
  );
};
