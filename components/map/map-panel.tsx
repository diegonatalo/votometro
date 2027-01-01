"use client";

import { useId, useMemo, useState, type KeyboardEvent } from "react";
import { closeCall } from "@/lib/close-call";
import { fmtInt, fmtPct, fmtVotes, normalize } from "@/lib/format";
import { marginPp, voteMargin, abstentionPct, turnoutPct, validPct, winner } from "@/lib/stats";
import type { Municipality, Tally } from "@/types";
import type { Candidate } from "@/types";
import { Avatar } from "@/components/candidate";
import { SplitBar } from "@/components/split-bar";

export type PanelEntity = {
  kind: "br" | "uf" | "mun";
  name: string;
  subtitle?: string;
  tally: Tally;
};

type Props = {
  entity: PanelEntity;
  /** Estado aberto no mapa (também quando `entity` é um município dele). */
  uf?: string;
  candidates: Candidate[];
  municipalities: Municipality[] | null;
  munisLoading: boolean;
  /** A carga dos municípios do estado falhou (o mapa mostra o aviso com "Tentar de novo"). */
  munisFailed?: boolean;
  selectedIbge?: string;
  onBack: () => void;
  onPickMuni: (m: Municipality) => void;
  onBackToUf?: () => void;
};

const Row = ({ k, v }: { k: string; v: string }) => {
  return (
    <div className="flex items-baseline justify-between gap-3 border-b border-line py-1.5 text-sm">
      <dt className="text-ink-2">{k}</dt>
      <dd className="font-data text-right">{v}</dd>
    </div>
  );
};

export const MapPanel = ({ entity, uf, candidates, municipalities, munisLoading, munisFailed = false, selectedIbge, onBack, onPickMuni, onBackToUf }: Props) => {
  const t = entity.tally;
  const p = validPct(t);
  const m = voteMargin(t);
  const sortId = useId();
  const filterId = useId();
  const hintId = useId();
  const [filter, setFilter] = useState("");
  const [filterUf, setFilterUf] = useState(uf);
  // Outro estado começa com a lista inteira: o filtro do anterior pareceria falta de dados.
  if (uf !== filterUf) {
    setFilterUf(uf);
    setFilter("");
  }
  const [sort, setSort] = useState<"name" | "margin" | "votes">("name");

  const lead = [
    { id: "lula", name: "Lula", pct: p.lula, votes: t.lula, color: "var(--lula)" },
    { id: "flavio", name: "Flávio Bolsonaro", pct: p.flavio, votes: t.flavio, color: "var(--flavio)" },
  ].sort((a, b) => b.votes - a.votes);

  const list = useMemo(() => {
    if (!municipalities) return [];
    const f = normalize(filter);
    const rows = f ? municipalities.filter((x) => normalize(x.name).includes(f)) : municipalities.slice();
    if (sort === "margin") rows.sort((a, b) => marginPp(b) - marginPp(a));
    else if (sort === "votes") rows.sort((a, b) => b.lula + b.flavio - (a.lula + a.flavio));
    else rows.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    return rows;
  }, [municipalities, filter, sort]);

  // A lista é uma parada só do Tab (em Minas Gerais seriam 853): dentro dela andam as setas, Home e
  // End. O Tab entra onde o foco esteve, no município aberto ou no primeiro.
  const [focused, setFocused] = useState<string>();
  const stop = [focused, selectedIbge].find((ibge) => ibge && list.some((x) => x.ibge === ibge)) ?? list[0]?.ibge;
  const moveInList = (e: KeyboardEvent<HTMLUListElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const buttons = [...e.currentTarget.querySelectorAll("button")];
    const at = buttons.indexOf(e.target as HTMLButtonElement);
    const to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: buttons.length - 1 }[e.key];
    if (at < 0 || to === undefined) return;
    e.preventDefault();
    buttons[to]?.focus();
  };

  return (
    <aside aria-label={`Detalhes: ${entity.name}`} className="card flex min-h-0 flex-col p-5 sm:p-7">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="section-eyebrow">{entity.kind === "br" ? "Brasil" : entity.kind === "uf" ? (uf === "DF" ? "Unidade da federação" : "Estado") : "Município"}</p>
          <h3 className="font-display mt-1.5 text-4xl leading-tight tracking-[-0.02em]">{entity.name}</h3>
          {entity.subtitle ? <p className="text-sm text-ink-3">{entity.subtitle}</p> : null}
        </div>
        {entity.kind !== "br" ? (
          <button
            type="button"
            onClick={entity.kind === "mun" && onBackToUf ? onBackToUf : onBack}
            className="shrink-0 cursor-pointer rounded-full border border-line px-3.5 py-2.5 text-sm font-semibold hover:bg-surface-2"
          >
            {entity.kind === "mun" && onBackToUf ? (uf === "DF" ? "← Distrito Federal" : "← Estado") : "← Brasil"}
          </button>
        ) : null}
      </div>

      <div className="mt-5 space-y-4">
        {lead.map((c) => (
          <div key={c.id} className="flex items-end justify-between gap-3">
            <div>
              <p className="flex items-center gap-2 text-sm font-medium">
                {candidates.find((x) => x.id === c.id) ? <Avatar c={candidates.find((x) => x.id === c.id) as Candidate} /> : <span className="inline-block h-2.5 w-2.5" style={{ background: c.color }} aria-hidden="true" />}
                {c.name}
              </p>
              <p className="font-data text-xs text-ink-2">{fmtInt(c.votes)} votos</p>
            </div>
            <p className="font-display text-4xl leading-none tracking-[-0.02em]" style={{ color: c.color }}>{fmtPct(c.pct)}</p>
          </div>
        ))}
        <SplitBar lula={t.lula} flavio={t.flavio} height={10} />
        <p className="text-sm text-ink-2">
          {winner(t) === "tie"
            ? "Votos iguais."
            : `Diferença: ${fmtVotes(Math.abs(m))} (${fmtPct(Math.abs(marginPp(t)))}) a favor de ${m > 0 ? "Lula" : "Flávio Bolsonaro"}.`}
        </p>
      </div>

      <dl className="mt-5">
        <Row k="Votos válidos" v={fmtInt(t.lula + t.flavio)} />
        <Row k="Brancos" v={`${fmtInt(t.blank)} (${fmtPct(t.turnout ? (t.blank / t.turnout) * 100 : 0)})`} />
        <Row k="Nulos" v={`${fmtInt(t.nullVotes)} (${fmtPct(t.turnout ? (t.nullVotes / t.turnout) * 100 : 0)})`} />
        <Row k="Abstenção" v={`${fmtInt(t.abstentions)} (${fmtPct(abstentionPct(t))})`} />
        <Row k="Comparecimento" v={`${fmtInt(t.turnout)} (${fmtPct(turnoutPct(t))})`} />
        <Row k="Eleitores aptos" v={fmtInt(t.eligible)} />
        {t.notInstalled > 0 ? <Row k="Em seções não instaladas" v={fmtInt(t.notInstalled)} /> : null}
        <Row k="Seções totalizadas" v={`${fmtInt(t.countedSections)} de ${fmtInt(t.sections)}`} />
      </dl>
      <p className="mt-3 text-xs text-ink-3">
        Percentuais: candidatos e diferença sobre os votos válidos; brancos e nulos sobre o comparecimento; abstenção e comparecimento sobre os eleitores aptos.
      </p>

      {entity.kind !== "br" ? (
        <div className="mt-4 flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2">
            <h4 className="section-eyebrow">Municípios {municipalities ? `(${fmtInt(municipalities.length)})` : ""}</h4>
            <label className="sr-only" htmlFor={sortId}>Ordenar municípios</label>
            <select
              id={sortId}
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className="rounded-full border border-line bg-surface px-3 py-1.5 text-xs"
            >
              <option value="name">A–Z</option>
              <option value="margin">Mais Lula → Flávio</option>
              <option value="votes">Mais votos válidos</option>
            </select>
          </div>
          <label className="sr-only" htmlFor={filterId}>Filtrar municípios</label>
          <input
            id={filterId}
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filtrar municípios…"
            className="mt-2 h-10 w-full rounded-full border border-line bg-bg px-4 text-sm placeholder:text-ink-3"
          />
          {munisLoading && !municipalities ? (
            <div className="mt-2 space-y-1.5" aria-busy="true">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="skeleton h-7 rounded-md" />
              ))}
            </div>
          ) : munisFailed && !municipalities ? (
            <p className="mt-2 border-t border-line px-1.5 py-3 text-sm text-ink-2">A lista de municípios não carregou.</p>
          ) : (
            <ul className="scroll-thin mt-2 max-h-72 overflow-y-auto border-t border-line" onKeyDown={moveInList} aria-label="Lista de municípios" aria-describedby={hintId}>
              {list.map((x) => {
                const pc = validPct(x);
                const win = winner(x);
                const close = closeCall(x, 1);
                return (
                  <li key={x.ibge} style={{ contentVisibility: "auto", containIntrinsicSize: "0 32px" }}>
                    <button
                      type="button"
                      onClick={() => onPickMuni(x)}
                      onFocus={() => setFocused(x.ibge)}
                      tabIndex={x.ibge === stop ? 0 : -1}
                      aria-current={selectedIbge === x.ibge}
                      className={`flex w-full items-center justify-between gap-2 border-b border-line px-1.5 py-1.5 text-left text-sm hover:bg-surface-2 ${selectedIbge === x.ibge ? "bg-surface-2 font-semibold" : ""}`}
                    >
                      <span className="truncate">{x.name}</span>
                      <span className="font-data shrink-0 text-right text-xs">
                        <span className="flex items-center justify-end gap-1.5">
                          <span className="inline-block h-2 w-2 rounded-[2px]" style={{ background: win === "lula" ? "var(--lula)" : win === "flavio" ? "var(--flavio)" : "var(--ink-3)" }} aria-hidden="true" />
                          L {fmtPct(pc.lula, 1)} · F {fmtPct(pc.flavio, 1)}
                        </span>{" "}
                        {close ? <span className="block text-ink-2">{close}</span> : null}
                      </span>
                    </button>
                  </li>
                );
              })}
              {list.length === 0 ? <li className="px-1.5 py-3 text-sm text-ink-3">Nenhum município encontrado.</li> : null}
            </ul>
          )}
          <p id={hintId} className="sr-only">Use as setas para andar pela lista.</p>
          {/* existe antes do filtro, para o leitor de tela anunciar o resultado sem sair do campo */}
          <p role="status" className="sr-only">
            {filter.trim() && municipalities
              ? list.length === 0
                ? "Nenhum município encontrado."
                : `${fmtInt(list.length)} ${list.length === 1 ? "município" : "municípios"}`
              : ""}
          </p>
        </div>
      ) : null}
    </aside>
  );
};
