# Decisões de experiência e interface

> Cores, tipografia, espaçamento e estados estão no [DESIGN.md](../DESIGN.md). Aqui ficam as decisões de uso e os motivos.

## Quem usa

| Pessoa | O que procura | Como a interface responde |
|---|---|---|
| CFO | Um plano de cortes defensável | A meta já vem preenchida com o estouro do período e do centro filtrado |
| Controller | A causa de um desvio | O maior estouro aparece explicado na abertura, com categoria e mês |
| Quem avalia o projeto | Entender em um minuto | A página inicial mostra números calculados e abre a demonstração em um clique |

## Decisões

1. **A ordem segue a decisão.** O painel responde onde o ano vai fechar, por que desviou e o que fazer. A composição do custo vem depois.
2. **O título é a conclusão.** "2026 deve fechar 25,8% acima do orçado" substitui um rótulo genérico.
3. **Tabela antes de gráfico.** Barras ordenadas substituem a rosca. O gráfico de linha existe só onde o tempo importa e tem os valores em tabela.
4. **A interface diz quando o recorte muda.** O orçamento é mensal e por centro. Se o filtro não se aplica, uma nota explica, também no relatório impresso.
5. **Resultado antigo fica marcado.** Ao mudar um corte, a simulação e a comparação avisam que precisam ser refeitas.
6. **Nada é apagado em silêncio.** O 13º cenário é recusado, com a explicação, em vez de excluir o mais antigo.
7. **Os filtros ficam no endereço.** O link copiado abre a mesma visão, inclusive no relatório.
8. **Explorar funciona sem Superset.** O cruzamento por duas dimensões é próprio. O painel externo só aparece quando configurado.

## Acessibilidade

- Meta: WCAG 2.1 AA. O axe roda nas cinco páginas, sem violações. Isso não substitui um teste com pessoas que usam leitor de tela, que ainda não foi feito.
- Todas as ações funcionam por teclado, com foco visível e link para pular ao conteúdo.
- A cor nunca é o único sinal: desvios têm sinal de mais ou menos e a matriz mostra o valor.
- Sem rolagem horizontal da página a 320 px, o equivalente a zoom de 400% em 1280 px. Tabelas largas rolam dentro da própria área.
- Movimento reduzido e cores forçadas do sistema são respeitados.

## Antes e depois

![Painel e simulações, antes e depois](../docs/images/antes-e-depois.png)
