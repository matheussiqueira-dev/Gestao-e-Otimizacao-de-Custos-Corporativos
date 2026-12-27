import type { Metadata } from "next";
import { Suspense } from "react";

import { Loading } from "@/components/ui";
import { ReportView } from "@/features/report/report-view";

export const metadata: Metadata = {
  title: "Relatório executivo",
  description: "Fechamento do ano, causas do desvio e oportunidades de corte em formato para impressão ou PDF.",
  alternates: { canonical: "/relatorio" }
};

export default function ReportPage() {
  return (
    <Suspense fallback={<Loading height={900}>Montando o relatório</Loading>}>
      <ReportView />
    </Suspense>
  );
}
