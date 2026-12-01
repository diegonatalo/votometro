"use client";

import { useTheme } from "@/hooks/use-theme";
import { useMounted } from "@/hooks/use-mounted";
import { THEME_KEY } from "@/lib/storage-keys";
import { legendBins, TIE_FILL, type ThemeName } from "@/lib/colors";

export function useThemeName(): ThemeName {
  const { theme } = useTheme(THEME_KEY);
  const mounted = useMounted();
  return mounted && theme === "dark" ? "dark" : "light";
}

const NAME = { lula: "Lula", flavio: "Flávio" } as const;

/** Limites entre as 8 faixas, da esquerda para a direita: cada rótulo fica na borda real (posição n/8). */
const EDGES = ["70", "60", "55", "50", "55", "60", "70"] as const;

/** Legenda em faixas: Lula 70%+ … 50% … Flávio 70%+, e a cor de empate centralizada abaixo. */
export const Legend = () => {
  const theme = useThemeName();
  const bins = legendBins(theme);
  return (
    <figure className="w-full max-w-md" aria-label="Legenda do mapa: cor pelo candidato à frente, intensidade pelo percentual dos votos válidos; cinza para empate">
      <div className="flex h-3 w-full gap-0.5 overflow-hidden rounded-full" aria-hidden="true">
        {bins.map((b) => (
          <div key={`${b.leader}-${b.label}`} className="flex-1" style={{ background: b.color }} title={`${NAME[b.leader]} ${b.label}`} />
        ))}
      </div>
      <div className="font-data relative mt-1 h-4 text-xs text-ink-2" aria-hidden="true">
        {EDGES.map((edge, i) => (
          <span key={i} className="absolute top-0 -translate-x-1/2" style={{ left: `${((i + 1) / bins.length) * 100}%` }}>
            {edge}
          </span>
        ))}
      </div>
      <figcaption className="font-data mt-0.5 flex justify-between text-xs text-ink-2">
        <span aria-hidden="true">← Lula</span>
        <span aria-hidden="true">% dos válidos</span>
        <span aria-hidden="true">Flávio →</span>
        <ul className="sr-only">
          {bins.map((b) => (
            <li key={`${b.leader}-${b.label}`}>{`${NAME[b.leader]} à frente com ${b.label} dos votos válidos`}</li>
          ))}
        </ul>
      </figcaption>
      <p className="font-data mt-1 flex items-center justify-center gap-1.5 text-xs text-ink-2">
        <span aria-hidden="true" className="inline-block size-3 rounded-full" style={{ background: TIE_FILL[theme] }} />
        Empate
      </p>
    </figure>
  );
};
