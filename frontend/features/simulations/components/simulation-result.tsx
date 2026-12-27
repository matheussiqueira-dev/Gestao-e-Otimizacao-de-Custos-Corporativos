import { Block, Notice, Stat, StatRow, TableRegion } from "@/components/ui";
import { downloadCsv } from "@/lib/csv";
import { formatCompactPercent, formatCurrency } from "@/lib/format";
import type { ImpactRankingItem, SimulationResponse } from "@/lib/types";

import { buildSimulationCsv } from "../csv";

function ImpactTable({ items, heading, label }: { items: ImpactRankingItem[]; heading: string; label: string }) {
  return (
    <TableRegion label={label}>
      <table>
        <thead>
          <tr>
            <th scope="col">{heading}</th>
            <th scope="col" className="num">
              Custo atual
            </th>
            <th scope="col" className="num">
              Economia
            </th>
            <th scope="col" className="num">
              Economia %
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.entity_id}>
              <th scope="row">{item.entity_name}</th>
              <td className="num">{formatCurrency(item.baseline_amount)}</td>
              <td className="num">{formatCurrency(item.estimated_savings)}</td>
              <td className="num">{formatCompactPercent(item.impact_percent)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </TableRegion>
  );
}

export function SimulationResult({ result, period, stale }: { result: SimulationResponse; period: string; stale: boolean }) {
  return (
    <div className="block" id="resultado-simulacao" style={{ marginTop: 32 }}>
      <div className="block-head">
        <div>
          <h3>Resultado</h3>
          <p className="note">Cortes aplicados ao custo de {period}.</p>
        </div>
        <div className="actions">
          <button type="button" className="button" onClick={() => downloadCsv("simulacao-custos.csv", buildSimulationCsv(result))}>
            Baixar resultado em CSV
          </button>
        </div>
      </div>
      {stale && <Notice kind="warning">Os cortes ou o período mudaram. Clique em Executar simulação para atualizar o resultado.</Notice>}
      <StatRow label="Resultado da simulação">
        <Stat label="Custo atual" value={formatCurrency(result.baseline_total)} />
        <Stat label="Custo projetado" value={formatCurrency(result.projected_total)} />
        <Stat label="Economia estimada" value={formatCurrency(result.estimated_savings)} note={`${formatCompactPercent(result.impact_percent)} do custo atual`} />
      </StatRow>
      <div className="split even" style={{ marginTop: 32 }}>
        <Block title="Economia por centro">
          <ImpactTable items={result.center_impact_ranking} heading="Centro" label="Tabela de impacto por centro" />
        </Block>
        <Block title="Economia por categoria">
          <ImpactTable items={result.category_impact_ranking} heading="Categoria" label="Tabela de impacto por categoria" />
        </Block>
      </div>
    </div>
  );
}
