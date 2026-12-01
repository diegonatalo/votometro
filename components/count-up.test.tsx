import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CountUp } from "./count-up";

type Callback = (entries: { isIntersecting: boolean }[]) => void;
let observers: { cb: Callback; disconnected: boolean }[] = [];

class FakeObserver {
  private entry: { cb: Callback; disconnected: boolean };
  constructor(cb: Callback) {
    this.entry = { cb, disconnected: false };
    observers.push(this.entry);
  }
  observe() {}
  disconnect() {
    this.entry.disconnected = true;
  }
}

const emit = (isIntersecting: boolean) => act(() => observers[0]!.cb([{ isIntersecting }]));

const setReducedMotion = (reduce: boolean) => {
  vi.spyOn(window, "matchMedia").mockImplementation(
    (query: string) => ({ matches: reduce && query.includes("reduce"), media: query, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList,
  );
};

describe("CountUp", () => {
  beforeEach(() => {
    observers = [];
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
    setReducedMotion(false);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("já visível ao carregar: mantém o valor real, sem saltar para 0", () => {
    render(<CountUp value={1234} />);
    expect(screen.getByText("1.234")).toBeInTheDocument();
    emit(true);
    act(() => vi.advanceTimersByTime(50));
    expect(screen.getByText("1.234")).toBeInTheDocument();
    expect(observers[0]!.disconnected).toBe(true);
  });

  it("fora da tela ao carregar: zera e conta até o valor ao entrar", () => {
    render(<CountUp value={1234} duration={500} />);
    emit(false);
    expect(screen.getByText("0")).toBeInTheDocument();
    emit(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(screen.getByText("1.234")).toBeInTheDocument();
  });

  it("com movimento reduzido, não observa nem anima", () => {
    setReducedMotion(true);
    render(<CountUp value={52.5} kind="pct" />);
    expect(observers).toHaveLength(0);
    expect(screen.getByText("52,50%")).toBeInTheDocument();
  });
});
