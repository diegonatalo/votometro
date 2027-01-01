import { CUTOFF_MIN } from "@/lib/overtime-cutoff";

/**
 * URL pública do site. Para outro domínio, defina NEXT_PUBLIC_SITE_URL no build.
 * Com `||`, a variável vazia também fica com o padrão.
 */
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL || "https://votometrobr.vercel.app").replace(/\/+$/, "");
export const SITE_NAME = "Votômetro";

/** Repositório público, no rodapé. */
export const SOURCE_URL = "https://github.com/diegonatalo/votometro";
export const SITE_TITLE = "Votômetro — Apuração do 2º turno 2026";
export const SITE_DESCRIPTION =
  "Resultado do 2º turno da eleição presidencial de 25/10/2026 por estado e município, em mapa interativo, com dados oficiais do TSE e fonte e horário de referência em cada número.";

/** Título e descrição de `/app` (a landing `/` usa os do site). */
export const APP_TITLE = "Resultado por estado e município";
export const APP_DESCRIPTION =
  `Mapa interativo e tabelas do 2º turno da eleição presidencial de 2026 por estado e município, com a comparação com o 1º turno e as seções que fecharam mais de ${CUTOFF_MIN} minutos depois das 17h. Dados oficiais do TSE.`;
