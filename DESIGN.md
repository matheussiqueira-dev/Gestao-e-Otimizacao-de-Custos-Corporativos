# Design da interface

Decisões que valem para todas as telas. Uma mudança visual que contrarie este arquivo deve atualizá-lo primeiro.

## Público e trabalho

- **CFO:** quer saber em segundos onde o ano vai fechar e qual plano de cortes resolve.
- **Controller:** investiga um desvio até o centro, a categoria e o mês, e leva o número para planilha ou reunião.

Os dois já leem planilhas densas. A interface precisa caber muito número na tela sem perder a leitura, e cada número precisa de unidade, período e comparação.

## Direções avaliadas

| Direção | Ideia | Por que sim ou não |
| --- | --- | --- |
| **Formulário contínuo** (escolhida) | Papel branco com faixas verdes claras nas linhas das tabelas, como nos relatórios impressos da contabilidade, e lápis vermelho só para estouro | Vem do material do próprio público, favorece tabelas largas, imprime bem e deixa uma única cor de alarme |
| Terminal financeiro | Fundo escuro, texto denso, várias cores vivas | Bom para tempo real, que o produto não tem; imprime mal e cansa em leitura longa |
| Relatório de conselho | Serifada, muito branco, poucos números por página | Elegante, mas obriga o controller a abrir mais telas para investigar |

## Cores

| Token | Valor | Função |
| --- | --- | --- |
| `--paper` | `#ffffff` | Fundo |
| `--bar` | `#eaf2ec` | Faixa alternada das tabelas e áreas de apoio |
| `--ink` | `#17201b` | Texto e números |
| `--ink-soft` | `#4a574f` | Rótulos e texto secundário |
| `--rule` | `#c3cfc6` | Linhas de separação |
| `--control` | `#6b7a71` | Borda de campos e botões (3:1 no mínimo) |
| `--green` | `#1d5c43` | Realizado, projeção, links e ação principal |
| `--plan` | `#6b756f` | Orçamento |
| `--over` | `#b02a1f` | Acima do orçado ou aumento de custo |
| `--under` | `#2a5d8f` | Abaixo do orçado |

Vermelho e azul formam o par divergente da matriz, com o branco no meio. Verde não significa "bom": é a cor do que foi gasto. Nenhum estado depende só da cor: há sempre sinal (+ ou −) ou texto.

## Tipografia

IBM Plex Sans, local, uma família só. Os algarismos têm largura fixa, então as colunas alinham sem ajuste, e 1, 7 e 0 não se confundem. Escala: 13, 15, 18, 24 e 34 px. Pesos 400 e 600. Sem caixa alta e sem rótulo acima de título.

## Espaço, forma e densidade

- Base de 4 px. 8 dentro de um grupo, 16 entre grupos, 56 entre seções (40 no celular).
- Largura máxima de 1280 px. Texto corrido até 72 caracteres.
- Raio de 4 px em controles. Tabelas e seções não têm caixa, sombra nem raio.
- Uma seção começa pela resposta em uma frase, depois mostra o número e por fim a tabela.
- Linhas de tabela com 36 px; alvos de toque com 44 px no celular.

## Gráficos e tabelas

- Gráfico só quando a forma responde à pergunta: linha para tempo, barra ordenada para comparar. Sem rosca, sem dois eixos.
- Eixo de valor começa em zero. Realizado em linha cheia, projeção tracejada com faixa de 80%, orçamento em degraus cinza.
- Todo gráfico tem os dados em tabela logo abaixo e um valor exato ao apontar.
- Números à direita, texto à esquerda, cabeçalho com unidade. Tabela larga rola dentro da própria área, com o nome da linha fixo.
- SVG próprio, sem biblioteca: menos JavaScript, imprime nítido e segue estes tokens.

## Estados

- **Carregando:** diz o que está carregando e reserva o espaço.
- **Vazio:** diz a causa e a ação que resolve.
- **Erro:** diz o que falhou e oferece tentar de novo. Um resultado antigo fica visível, marcado como desatualizado.
- **Demonstração:** aviso fixo de dados sintéticos em todas as páginas, inclusive na impressão.

## Texto

Português direto, em frases curtas. O botão diz o que faz ("Encontrar plano", "Baixar CSV"). Termos da área ficam (orçado, realizado, desvio); jargão em inglês sai. Nome do produto: Cost Intelligence Platform.

## Evitar

Gradientes, transparência, sombra difusa, cartão dentro de cartão, selo decorativo, ícone genérico, contagem sem valor de decisão ("3 módulos"), promessa sem número e animação que não responda a uma ação.
