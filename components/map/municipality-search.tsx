"use client";

import { useId, useMemo, useState } from "react";
import { normalize } from "@/lib/format";
import type { MunicipalityName } from "@/types";

type Props = {
  municipalities: MunicipalityName[] | null;
  onWake: () => void;
  onPick: (m: MunicipalityName) => void;
};

export const MunicipalitySearch = ({ municipalities, onWake, onPick }: Props) => {
  const id = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const index = useMemo(() => (municipalities ?? []).map((m) => ({ m, n: normalize(m.name) })), [municipalities]);
  const results = useMemo(() => {
    const n = normalize(q);
    if (n.length < 2) return [];
    const exact: MunicipalityName[] = [];
    const starts: MunicipalityName[] = [];
    const contains: MunicipalityName[] = [];
    for (const r of index) {
      if (r.n === n) exact.push(r.m);
      else if (r.n.startsWith(n)) starts.push(r.m);
      else if (r.n.includes(n)) contains.push(r.m);
    }
    return [...exact, ...starts, ...contains].slice(0, 8);
  }, [q, index]);

  const pick = (m: MunicipalityName) => {
    onPick(m);
    setQ(`${m.name} — ${m.uf}`);
    setOpen(false);
  };

  return (
    <div className="relative w-full max-w-sm">
      <label htmlFor={`${id}-in`} className="sr-only">Buscar município</label>
      <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 fill-none stroke-ink-3 stroke-2 [stroke-linecap:round]" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
      <input
        id={`${id}-in`}
        type="search"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={`${id}-list`}
        aria-autocomplete="list"
        aria-activedescendant={open && results[active] ? `${id}-o-${active}` : undefined}
        autoComplete="off"
        placeholder={municipalities ? "Buscar município…" : "Buscar município (carrega os municípios)…"}
        value={q}
        onFocus={() => { onWake(); setOpen(true); }}
        onChange={(e) => { setQ(e.target.value); setActive(0); setOpen(true); }}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((a) => Math.min(results.length - 1, a + 1)); }
          else if (e.key === "ArrowUp") { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); }
          else if (e.key === "Enter" && open && results[active]) { e.preventDefault(); pick(results[active]); }
          else if (e.key === "Escape") setOpen(false);
        }}
        className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-11 text-[0.95rem] placeholder:text-ink-3"
      />
      {open && q.trim().length >= 2 ? (
        <ul id={`${id}-list`} role="listbox" aria-label="Municípios encontrados" className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow)]">
          {results.length === 0 ? (
            <li className="px-3 py-2 text-sm text-ink-3" role="option" aria-selected="false">
              {municipalities ? "Nenhum município encontrado" : "Carregando municípios…"}
            </li>
          ) : (
            results.map((m, i) => (
              <li
                key={m.ibge}
                id={`${id}-o-${i}`}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => { e.preventDefault(); pick(m); }}
                onMouseEnter={() => setActive(i)}
                className={`flex cursor-pointer items-baseline justify-between px-4 py-2 text-sm ${i === active ? "bg-inv text-inv-ink" : ""}`}
              >
                <span>{m.name}</span>
                <span className="font-data text-xs opacity-80">{m.uf}</span>
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
};
