"use client";

import { useMemo } from "react";

import { BarChart } from "@/components/charts";
import { KpiCard, Panel } from "@/components/ui";
import { formatCompactPercent, formatCurrency } from "@/lib/format";
import type { SimulationResponse } from "@/lib/types";

export function SimulationResult({ result }: { result: SimulationResponse }) {
  const centerChart = useMemo(
    () => ({
      labels: result.center_impact_ranking.map((item) => item.entity_name),
      datasets: [
        {
          label: "Economia estimada por centro",
          data: result.center_impact_ranking.map((item) => item.estimated_savings),
          backgroundColor: "#0f4c81"
        }
      ]
    }),
    [result]
  );

  return (
    <>
      <section id="resultado-simulacao" className="grid metrics-grid" aria-label="Resultado da simulação">
        <KpiCard label="Baseline" value={formatCurrency(result.baseline_total)} subtitle="Custo total de referência" />
        <KpiCard label="Projetado" value={formatCurrency(result.projected_total)} subtitle="Após aplicação dos cortes" />
        <KpiCard label="Economia estimada" value={formatCurrency(result.estimated_savings)} tone="positive" />
        <KpiCard label="Impacto percentual" value={formatCompactPercent(result.impact_percent)} tone="positive" />
      </section>

      <section className="grid panels-grid">
        <Panel title="Ranking de impacto por centro" subtitle="Centros com maior economia absoluta no cenário projetado.">
          <div className="chart-shell">
            <BarChart data={centerChart} ariaLabel="Gráfico de barras com a economia estimada por centro de custo" />
          </div>
        </Panel>

        <Panel title="Ranking de impacto por categoria" subtitle="Categorias priorizadas para execução do plano de redução.">
          <div className="table-shell" role="region" aria-label="Tabela de impacto por categoria" tabIndex={0}>
            <table>
              <caption className="table-caption">Resumo consolidado das categorias no cenário simulado.</caption>
              <thead>
                <tr>
                  <th scope="col">Categoria</th>
                  <th scope="col">Baseline</th>
                  <th scope="col">Projetado</th>
                  <th scope="col">Economia</th>
                  <th scope="col">Impacto</th>
                </tr>
              </thead>
              <tbody>
                {result.category_impact_ranking.map((item) => (
                  <tr key={item.entity_id}>
                    <td>{item.entity_name}</td>
                    <td>{formatCurrency(item.baseline_amount)}</td>
                    <td>{formatCurrency(item.projected_amount)}</td>
                    <td>
                      <span className="badge badge-positive">{formatCurrency(item.estimated_savings)}</span>
                    </td>
                    <td>{formatCompactPercent(item.impact_percent)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </section>
    </>
  );
}
