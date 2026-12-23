"use client";

import { useId, useMemo, useRef, useState } from "react";
import { searchMunicipalities, toSearchEntries } from "@/lib/municipality-index";
import type { MunicipalityName } from "@/types";

type Props = {
  municipalities: MunicipalityName[] | null;
  /** A lista de municípios não carregou. */
  failed?: boolean;
  onWake: () => void;
  onPick: (m: MunicipalityName) => void;
};

export const MunicipalitySearch = ({ municipalities, failed = false, onWake, onPick }: Props) => {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const entries = useMemo(() => toSearchEntries(municipalities ?? []), [municipalities]);
  const results = useMemo(() => searchMunicipalities(entries, q), [entries, q]);
  const message =
    !open || q.trim().length < 2 || results.length > 0 ? null : municipalities ? "Nenhum município encontrado" : failed ? null : "Carregando municípios…";

  const pick = (m: MunicipalityName) => {
    onPick(m);
    setQ(`${m.name} — ${m.uf}`);
    setOpen(false);
  };

  return (
    <div className="w-full max-w-sm">
      <div className="relative">
        <label htmlFor={`${id}-in`} className="sr-only">Buscar município</label>
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute top-1/2 left-4 h-[18px] w-[18px] -translate-y-1/2 fill-none stroke-ink-3 stroke-2 [stroke-linecap:round]" aria-hidden="true"><circle cx="11" cy="11" r="6.5" /><path d="m16 16 4.5 4.5" /></svg>
        <input
          ref={inputRef}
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
        {open && results.length > 0 ? (
          <ul id={`${id}-list`} role="listbox" aria-label="Municípios encontrados" className="absolute left-0 right-0 top-full z-30 mt-1.5 overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow)]">
            {results.map((m, i) => (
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
            ))}
          </ul>
        ) : null}
        {/* as duas regiões existem antes da mensagem, para o leitor de tela anunciar */}
        <div role="status">
          {message ? (
            <p className="absolute left-0 right-0 top-full z-30 mt-1.5 rounded-2xl border border-line bg-surface px-4 py-2 text-sm text-ink-3 shadow-[var(--shadow)]">{message}</p>
          ) : null}
        </div>
      </div>
      <div role="alert">
        {failed && !municipalities ? (
          <div className="mt-2 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3 text-sm">
            <span>Não foi possível carregar a lista de municípios.</span>
            {/* o botão some ao tentar de novo: o foco volta para o campo */}
            <button type="button" onClick={() => { onWake(); inputRef.current?.focus(); }} className="shrink-0 cursor-pointer rounded-full bg-inv px-4 py-2 font-semibold text-inv-ink hover:opacity-90">
              Tentar de novo
            </button>
          </div>
        ) : null}
      </div>
    </div>
  );
};
