import type { Metadata } from "next";
import Link from "next/link";

import { Block, Notice, Section } from "@/components/ui";
import { MatrixTable } from "@/features/dashboard/components/matrix-table";
import { ForecastStats } from "@/features/dashboard/components/forecast-summary";
import { describeClosing } from "@/features/dashboard/forecast";
import { readHomeSnapshot } from "@/features/home/snapshot";
import { formatPeriod } from "@/lib/format";
import { resolveDataSource } from "@/lib/server/data-source";

export const metadata: Metadata = {
  alternates: { canonical: "/" }
};

const REPOSITORY_URL = "https://github.com/matheussiqueira-dev/Gestao-e-Otimizacao-de-Custos-Corporativos";

export default async function HomePage() {
  const snapshot = await readHomeSnapshot();
  const isDemo = resolveDataSource() === "demo";

  return (
    <>
      <div className="page-header">
        <div>
          <h1 className="answer wide">Saiba onde o custo do ano vai fechar, por que desviou e o que cortar</h1>
          <p className="lead">Ferramenta para CFO e controladoria que parte dos lançamentos e do orçamento por centro de custo.</p>
        </div>
        <div className="actions">
          <Link href="/dashboard" className="button button-primary">
            {isDemo ? "Abrir a demonstração" : "Abrir o painel"}
          </Link>
        </div>
      </div>

      {snapshot ? (
        <div className="section" style={{ marginTop: 32 }}>
          <h2>{describeClosing(snapshot.forecast)}</h2>
          <div style={{ marginTop: 16 }}>
            <ForecastStats forecast={snapshot.forecast} />
          </div>
          <div style={{ marginTop: 32 }}>
            <Block title="Desvio do orçado por centro e mês" note={`${formatPeriod(snapshot.matrix.period_start, snapshot.matrix.period_end)}.`}>
              <MatrixTable matrix={snapshot.matrix} />
            </Block>
          </div>
        </div>
      ) : (
        <Notice kind="warning">Os números não puderam ser carregados agora. Abra o painel para tentar de novo.</Notice>
      )}

      <Section title="O que dá para responder">
        <dl className="definition">
          <dt>
            <Link href="/dashboard#fechamento">Onde vamos fechar o ano?</Link>
          </dt>
          <dd>Projeção mês a mês por centro, com faixa de 80%. Volte a um mês passado e confira se o modelo teria acertado.</dd>
          <dt>
            <Link href="/dashboard#desvio">Por que desviamos?</Link>
          </dt>
          <dd>O desvio de cada centro separado por categoria e por mês, com o mês em que o gasto mudou de patamar.</dd>
          <dt>
            <Link href="/simulacoes">O que cortar?</Link>
          </dt>
          <dd>Informe quanto precisa economizar e o que não pode ser cortado. O plano começa pelo que mais cresceu.</dd>
          <dt>
            <Link href="/relatorio">O que levar para a reunião?</Link>
          </dt>
          <dd>Um relatório com os mesmos números, pronto para imprimir ou salvar em PDF.</dd>
        </dl>
      </Section>

      <Section title="Como foi feito">
        <dl className="definition">
          <dt>Projeção</dt>
          <dd>Suavização exponencial com tendência amortecida, ajustada para cada centro de custo.</dd>
          <dt>Explicações</dt>
          <dd>Regras fixas aplicadas aos números, sem texto gerado por IA. A mesma entrada gera sempre a mesma frase.</dd>
          <dt>Demonstração</dt>
          <dd>Roda sem banco de dados. Os cálculos em TypeScript são comparados com os da API em Python a cada mudança e precisam ser idênticos.</dd>
          <dt>Código</dt>
          <dd>
            FastAPI, PostgreSQL e Next.js, com licença MIT. <a href={REPOSITORY_URL}>Ver o repositório no GitHub</a>
          </dd>
        </dl>
      </Section>
    </>
  );
}
