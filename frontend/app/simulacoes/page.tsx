import type { Metadata } from "next";

import { SimulationsView } from "@/features/simulations/simulations-view";

export const metadata: Metadata = {
  title: "Simulações de redução de custos",
  description: "Monte cenários de corte por centro e categoria, compare estratégias e exporte o plano de redução.",
  alternates: { canonical: "/simulacoes" }
};

export default function SimulacoesPage() {
  return <SimulationsView />;
}
