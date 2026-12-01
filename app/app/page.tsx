import type { Metadata } from "next";
import { ResultsScreen } from "@/components/results-screen";
import { APP_DESCRIPTION, APP_TITLE } from "@/lib/site";

// Só título e descrição: o Open Graph (com a imagem) continua o do layout.
export const metadata: Metadata = { title: APP_TITLE, description: APP_DESCRIPTION, alternates: { canonical: "/app" } };

export default function Page() {
  return <ResultsScreen />;
}
