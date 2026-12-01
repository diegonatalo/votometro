import type { MetadataRoute } from "next";
import { loadNational, loadOvertime } from "@/lib/data";
import { latestDataDate } from "@/lib/data-date";
import { SITE_URL } from "@/lib/site";

export default function sitemap(): MetadataRoute.Sitemap {
  // Data da última geração dos dados (não a do build): só muda quando os números mudam.
  const lastModified = latestDataDate([loadNational().meta.generatedAt, loadOvertime().meta.generatedAt]);
  return ["/", "/app"].map((route) => ({ url: `${SITE_URL}${route}`, lastModified }));
}
