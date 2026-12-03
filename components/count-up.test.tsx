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

/** Texto que aparece na tela (a parte animada, `aria-hidden`). */
const visual = (container: HTMLElement) => container.querySelector("[aria-hidden='true']")!.textContent;
/** Texto que o leitor de tela e a busca da página encontram. */
const accessible = (container: HTMLElement) => container.querySelector(".sr-only")!.textContent;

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
    const { container } = render(<CountUp value={1234} />);
    expect(visual(container)).toBe("1.234");
    emit(true);
    act(() => vi.advanceTimersByTime(50));
    expect(visual(container)).toBe("1.234");
    expect(observers[0]!.disconnected).toBe(true);
  });

  it("fora da tela ao carregar: zera só a parte visual e conta até o valor ao entrar", () => {
    const { container } = render(<CountUp value={1234} duration={500} />);
    emit(false);
    expect(visual(container)).toBe("0");
    emit(true);
    act(() => vi.advanceTimersByTime(1000));
    expect(visual(container)).toBe("1.234");
  });

  it("o valor real fica sempre no DOM acessível, mesmo zerado fora da tela (VOT-15)", () => {
    const { container } = render(<CountUp value={1234} />);
    emit(false);
    expect(visual(container)).toBe("0");
    expect(accessible(container)).toBe("1.234");
    expect(screen.getByText("1.234")).toHaveClass("sr-only");
    expect(screen.queryByText("0")).toHaveAttribute("aria-hidden", "true");
  });

  it("ao imprimir, mostra o valor final mesmo fora da tela", () => {
    const { container } = render(<CountUp value={1234} />);
    emit(false);
    act(() => void window.dispatchEvent(new Event("beforeprint")));
    expect(visual(container)).toBe("1.234");
    expect(observers[0]!.disconnected).toBe(true);
  });

  it("com movimento reduzido, não observa nem anima", () => {
    setReducedMotion(true);
    const { container } = render(<CountUp value={52.5} kind="pct" />);
    expect(observers).toHaveLength(0);
    expect(visual(container)).toBe("52,50%");
    expect(accessible(container)).toBe("52,50%");
  });
});
