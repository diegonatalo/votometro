import { fmtPct, fmtVotes } from "@/lib/format";
import { valid, validPct, voteMargin, winner, WINNER_LABEL } from "@/lib/stats";
import type { Tally } from "@/types";

/**
 * Quem ficou à frente quando os dois percentuais saem iguais com `digits` casas ("50,0%" e "50,0%"):
 * sem este texto, só a cor diria. `null` quando os percentuais já se distinguem.
 */
export function closeCall(t: Pick<Tally, "lula" | "flavio">, digits: number): string | null {
  const p = validPct(t);
  if (valid(t) === 0 || fmtPct(p.lula, digits) !== fmtPct(p.flavio, digits)) return null;
  const w = winner(t);
  return w === "tie" ? "Empate: votos iguais" : `${WINNER_LABEL[w]} à frente por ${fmtVotes(Math.abs(voteMargin(t)))}`;
}
