"use client";

import { useEffect, useRef, useState } from "react";
import { fmtInt, fmtPct } from "@/lib/format";

type Props = {
  value: number;
  kind?: "int" | "pct";
  duration?: number;
};

/**
 * Número com contagem animada ao entrar na tela. O valor real aparece no HTML do servidor e continua na tela
 * quando o número já está visível ao carregar (sem piscar para 0). Só anima o que estava fora da tela, zerando
 * enquanto ainda não aparece. Sem animação com prefers-reduced-motion.
 *
 * A animação é só visual (`aria-hidden`): o valor real fica sempre no DOM num `sr-only`, para o leitor de tela e a
 * busca na página nunca encontrarem "0". Ao imprimir, a contagem pula para o valor final.
 */
export const CountUp = ({ value, kind = "int", duration = 1100 }: Props) => {
  const [shown, setShown] = useState(value);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    let first = true;
    const io = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((e) => e.isIntersecting);
        if (first) {
          first = false;
          // Já visível ao montar: mostra o valor final e não anima.
          if (visible) return io.disconnect();
          // Fora da tela: zera sem ninguém ver e anima quando entrar.
          setShown(0);
          return;
        }
        if (!visible) return;
        io.disconnect();
        const start = performance.now();
        const tick = (now: number) => {
          const t = Math.min(1, Math.max(0, (now - start) / duration));
          const eased = 1 - Math.pow(1 - t, 3);
          setShown(value * eased);
          if (t < 1) raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    const finish = () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      setShown(value);
    };
    window.addEventListener("beforeprint", finish);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("beforeprint", finish);
    };
  }, [value, duration]);

  const fmt = kind === "pct" ? fmtPct : fmtInt;
  return (
    <span ref={ref}>
      <span className="sr-only">{fmt(value)}</span>
      <span aria-hidden="true">{fmt(shown)}</span>
    </span>
  );
};
