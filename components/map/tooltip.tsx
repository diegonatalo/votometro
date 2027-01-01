import { fmtInt, fmtPct, fmtVotes } from "@/lib/format";
import { marginPp, voteMargin, turnoutPct, validPct } from "@/lib/stats";
import type { Tally } from "@/types";

export type TooltipInfo = {
  name: string;
  detail?: string;
  tally: Tally;
  x: number;
  y: number;
};

/** Altura da caixa com folga, para ela não sair por baixo do mapa. */
const HEIGHT = 230;

type Props = {
  info: TooltipInfo | null;
  width: number;
  height: number;
};

export const Tooltip = ({ info, width, height }: Props) => {
  if (!info) return null;
  const { tally: t } = info;
  const p = validPct(t);
  const m = voteMargin(t);
  const lead = [
    { id: "lula", name: "Lula", pct: p.lula, votes: t.lula, cls: "bg-lula" },
    { id: "flavio", name: "Flávio Bolsonaro", pct: p.flavio, votes: t.flavio, cls: "bg-flavio" },
  ].sort((a, b) => b.votes - a.votes);
  const W = 244;
  const left = info.x + 16 + W > width ? Math.max(4, info.x - W - 12) : info.x + 16;
  const top = Math.min(Math.max(4, info.y - 12), Math.max(4, height - HEIGHT));
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-20 rounded-2xl bg-inv p-4 text-sm text-inv-ink shadow-[var(--shadow)]"
      style={{ left, top, width: W }}
    >
      <p className="text-[0.95rem] font-bold leading-tight">{info.name}</p>
      {info.detail ? <p className="text-xs opacity-70">{info.detail}</p> : null}
      <ul className="mt-2 space-y-1">
        {lead.map((c) => (
          <li key={c.id} className="flex items-baseline justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <span className={`inline-block h-2.5 w-2.5 rounded-[3px] ${c.cls}`} aria-hidden="true" />
              {c.name}
            </span>
            <span className="font-data text-xs">
              <strong className="text-sm font-semibold">{fmtPct(c.pct)}</strong> · {fmtInt(c.votes)}
            </span>
          </li>
        ))}
      </ul>
      <p className="font-data mt-2.5 border-t border-current/20 pt-2 text-[0.7rem] leading-relaxed opacity-75">
        Margem: {fmtVotes(Math.abs(m))} ({fmtPct(Math.abs(marginPp(t)))})
        <br />
        Participação: {fmtPct(turnoutPct(t))} dos aptos
        <br />
        Votos e margem: % dos válidos
      </p>
    </div>
  );
};
