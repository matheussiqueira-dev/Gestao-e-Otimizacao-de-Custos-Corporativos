import type { Metadata } from "next";

import { PageHeader, Section } from "@/components/ui";
import { ExploreView } from "@/features/explore/explore-view";
import { parseSupersetUrl } from "@/lib/superset";

const supersetEmbedUrl = parseSupersetUrl(process.env.NEXT_PUBLIC_SUPERSET_EMBED_URL)?.href;

export const metadata: Metadata = {
  title: "Explorar custos",
  description: "Cruze centro, categoria, projeto e mês em uma tabela e baixe o resultado em CSV.",
  alternates: { canonical: "/bi" }
};

export default function ExplorePage() {
  return (
    <>
      <PageHeader title="Explorar custos" description="Cruze duas dimensões e veja o custo de cada combinação, com totais nos dois sentidos." />
      <ExploreView />
      {supersetEmbedUrl && (
        <Section
          title="Dashboard do Superset"
          lead="É preciso ter sessão aberta no Superset."
          actions={
            <a className="button" href={supersetEmbedUrl} target="_blank" rel="noreferrer">
              Abrir em nova aba
            </a>
          }
        >
          <iframe
            className="embed"
            title="Dashboard do Superset"
            src={supersetEmbedUrl}
            sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-downloads"
            referrerPolicy="no-referrer"
          />
        </Section>
      )}
    </>
  );
}
