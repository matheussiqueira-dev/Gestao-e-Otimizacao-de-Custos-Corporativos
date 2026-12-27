import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";

import { DemoBanner } from "@/components/demo-banner";
import { SiteHeader } from "@/components/site-header";

import "./globals.css";

// Self-hosted (OFL-1.1, @fontsource-variable): builds need no access to Google Fonts.
const sans = localFont({
  src: "../node_modules/@fontsource-variable/ibm-plex-sans/files/ibm-plex-sans-latin-wght-normal.woff2",
  variable: "--font-sans",
  weight: "100 700"
});

const NAME = "Cost Intelligence Platform";
const DESCRIPTION = "Projeção de fechamento do ano, causas do desvio orçamentário e planos de corte por centro de custo.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000"),
  title: { default: `${NAME}: gestão de custos para CFO e controladoria`, template: `%s | ${NAME}` },
  description: DESCRIPTION,
  applicationName: NAME,
  openGraph: { title: NAME, description: DESCRIPTION, type: "website", locale: "pt_BR", siteName: NAME },
  twitter: { card: "summary_large_image", title: NAME, description: DESCRIPTION }
};

export const viewport: Viewport = { themeColor: "#14432f" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The CSP nonce exists only per request, so pages cannot be prerendered.
  await connection();

  return (
    <html lang="pt-BR">
      <body className={sans.variable}>
        <a href="#main-content" className="skip-link">
          Pular para o conteúdo
        </a>
        <SiteHeader />
        <DemoBanner />
        <main id="main-content" className="main" tabIndex={-1}>
          {children}
        </main>
        <footer className="site-footer">
          <div className="site-footer-inner">
            <span>{NAME}</span>
            <a href="https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos">Código no GitHub</a>
          </div>
        </footer>
      </body>
    </html>
  );
}
