import type { Metadata } from "next";
import localFont from "next/font/local";
import { connection } from "next/server";

import { DemoBanner } from "@/components/demo-banner";
import { TopNavigation } from "@/components/top-navigation";

import "./globals.css";

// Self-hosted (OFL-1.1, @fontsource-variable): builds need no access to Google Fonts.
const sans = localFont({
  src: "../node_modules/@fontsource-variable/space-grotesk/files/space-grotesk-latin-wght-normal.woff2",
  variable: "--font-sans",
  weight: "300 700"
});

const serif = localFont({
  src: "../node_modules/@fontsource-variable/source-serif-4/files/source-serif-4-latin-wght-normal.woff2",
  variable: "--font-serif",
  weight: "200 900"
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "Cost Intelligence Platform",
    template: "%s | Cost Intelligence Platform"
  },
  description: "Plataforma para gestão, simulação e otimização de custos corporativos.",
  keywords: ["gestão de custos", "otimização financeira", "cfo", "simulação de custos", "business intelligence"],
  robots: {
    index: true,
    follow: true
  },
  openGraph: {
    title: "Cost Intelligence Platform",
    description: "Plataforma para gestão, simulação e otimização de custos corporativos.",
    type: "website",
    locale: "pt_BR",
    siteName: "Cost Intelligence Platform"
  },
  twitter: {
    card: "summary_large_image",
    title: "Cost Intelligence Platform",
    description: "Gestão e otimização de custos corporativos com inteligência analítica."
  }
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The CSP nonce exists only per request, so pages cannot be prerendered.
  await connection();

  return (
    <html lang="pt-BR">
      <body className={`${sans.variable} ${serif.variable}`}>
        <a href="#main-content" className="skip-link">
          Pular para o conteúdo
        </a>
        <div className="app-backdrop" />
        <header className="topbar">
          <div className="topbar-brand" role="presentation">
            <p className="brand-kicker">Cost Command Center</p>
            <p className="brand-subtitle">Gestão orientada por impacto financeiro</p>
          </div>
          <TopNavigation />
        </header>
        <DemoBanner />
        <main id="main-content" className="main-container">
          {children}
        </main>
      </body>
    </html>
  );
}
