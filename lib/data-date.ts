/**
 * Datas dos arquivos de dados, para o `lastModified` do sitemap: muda quando os dados mudam, não a cada build.
 * O `generatedAt` dos metadados está na hora de Brasília (UTC−3, sem horário de verão desde 2019),
 * no formato de `toLocaleString("pt-BR")`: "26/10/2026, 19:25:01".
 */
export function parseBrasiliaDateTime(s: string): Date | null {
  const m = /^(\d{2})\/(\d{2})\/(\d{4}),? (\d{2}):(\d{2})(?::(\d{2}))?$/.exec(s.trim());
  if (!m) return null;
  const [, d, mo, y, h, mi, sec = "00"] = m;
  const date = new Date(`${y}-${mo}-${d}T${h}:${mi}:${sec}-03:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** A data mais recente entre os `generatedAt` válidos; `undefined` se nenhum for legível. */
export function latestDataDate(generatedAt: readonly string[]): Date | undefined {
  const dates = generatedAt.map(parseBrasiliaDateTime).filter((d): d is Date => d !== null);
  if (dates.length === 0) return undefined;
  return new Date(Math.max(...dates.map((d) => d.getTime())));
}
