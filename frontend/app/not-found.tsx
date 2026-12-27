import type { Metadata } from "next";
import Link from "next/link";

import { PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Página não encontrada" };

export default function NotFound() {
  return (
    <PageHeader
      title="Página não encontrada"
      description="O endereço não existe. Confira o link ou siga para o painel de custos."
      actions={
        <Link href="/dashboard" className="button button-primary">
          Abrir o painel
        </Link>
      }
    />
  );
}
