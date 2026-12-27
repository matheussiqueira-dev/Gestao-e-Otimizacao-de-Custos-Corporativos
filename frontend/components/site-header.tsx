"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { BrandMark } from "./brand-mark";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Painel" },
  { href: "/simulacoes", label: "Simulações" },
  { href: "/relatorio", label: "Relatório" },
  { href: "/bi", label: "Explorar" }
];

export function SiteHeader() {
  const pathname = usePathname();

  return (
    <header className="site-header">
      <div className="site-header-inner">
        <Link href="/" className="brand" aria-current={pathname === "/" ? "page" : undefined}>
          <BrandMark />
          Cost Intelligence Platform
        </Link>
        <nav id="main-navigation" aria-label="Navegação principal">
          {NAV_ITEMS.map((item) => (
            <Link key={item.href} href={item.href} aria-current={pathname.startsWith(item.href) ? "page" : undefined}>
              {item.label}
            </Link>
          ))}
        </nav>
      </div>
    </header>
  );
}
