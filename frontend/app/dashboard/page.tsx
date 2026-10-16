import type { Metadata } from "next";
import { Suspense } from "react";

import { LoadingCards } from "@/components/ui";
import { DashboardView } from "@/features/dashboard/dashboard-view";

export const metadata: Metadata = {
  title: "Dashboard de custos",
  description: "Tendência, distribuição, desperdícios, anomalias, quick wins e desvio orçamentário com filtros compartilháveis.",
  alternates: { canonical: "/dashboard" }
};

export default function DashboardPage() {
  // DashboardView reads the URL query (useSearchParams), so it renders below a Suspense boundary.
  return (
    <Suspense fallback={<LoadingCards count={4} />}>
      <DashboardView />
    </Suspense>
  );
}
