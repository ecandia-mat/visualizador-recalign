# As duas heurísticas do RecAlign: h<sub>s</sub> e h<sub>c</sub>

Todas as imagens foram geradas com o próprio visualizador (os links abrem o mesmo estado no site).

## 1. Para que serve uma heurística no A\*

O RecAlign transforma o alinhamento num **caminho mínimo** no grafo de alinhamento *G<sub>A</sub>*, cujos estados são *(v, j, p, r)*: vértice do grafo, quanto da query já foi consumido, haplótipo atual e recombinações usadas. O A\* sempre expande o estado com menor

> f = g + h

em que **g** é o custo já pago (conhecido) e **h** é um *palpite* do custo que ainda falta até o fim (h\* é o valor real, desconhecido).

- Se h **nunca passa** de h\* (*admissível*), o A\* garante o alinhamento ótimo.
- Quanto mais **perto** de h\* (sem passar), menos estados o A\* precisa visitar.
- h = 0 é admissível mas inútil: vira Dijkstra e explora tudo que custa menos que a resposta.

As duas heurísticas do artigo respondem à mesma pergunta — *“quanto ainda vai custar alinhar o resto da query, Q[j:], se eu estou no haplótipo p?”* — usando **seeds**.

## 2. A ideia comum: seeds

A query é cortada em pedaços disjuntos de tamanho *k* (os *seeds*). Para cada haplótipo *p*, procura-se onde cada seed aparece **exatamente** em λ(p) — os *(k,p)-matches* ⟨u, i⟩ (seed *i* na posição *u*).

O argumento central é um “princípio da casa dos pombos”: **se um seed não aparece em lugar nenhum de λ(p), alinhar aquele pedaço da query contra p custa pelo menos uma edição** (ou então é preciso mudar de haplótipo, pagando ρ). Como os seeds são disjuntos, esses custos somam.

Exemplo do artigo (Fig. 2): dois haplótipos, *k = 3*, ρ = 2, ed = 1.

![Grafo da Fig. 2](img/01_fig2_grafo.png)

![Seeds, matches, cadeias e as duas tabelas](img/02_fig2_heuristicas.png)

*[abrir no visualizador](../index.html?preset=fig2&tab=heur)*

Na trilha de cada haplótipo: blocos coloridos sobre a sequência são matches que pertencem à **cadeia mais longa**; blocos tracejados acima são matches que existem mas **ficaram fora da cadeia**.

## 3. h<sub>s</sub> — heurística de seeds (Eq. 2)

Percorre os seeds **de trás para frente** e, para cada seed *i+1*, escolhe o mais barato entre três casos:

| caso | custo | quando |
|---|---|---|
| seed tem match em p | d(p, i+1) | o seed aparece em algum lugar de λ(p) |
| pagar uma edição | ed + d(p, i+1) | sempre possível |
| trocar de haplótipo | ρ + min<sub>p'</sub> d(p', i+1) | sempre possível (recombinação) |

e usa **h<sub>s</sub>(v, j, p, r) = d<sub>s</sub>(p, ⌊j/k⌋)**. Repare que:

- só depende do **haplótipo** e de **em qual seed a próxima posição da query cai** — não do vértice *v* nem de *r*. Por isso é uma tabela pequena |P| × S, calculada uma vez (as tabelas da imagem);
- conta só os seeds **depois** do atual (o seed atual pode já estar parcialmente alinhado);
- o caso “trocar de haplótipo” permite que a estimativa “recombine”: em p2, coluna 0, faltam os seeds 1, 2 e 3 (custaria 3), mas trocar para p1 custa ρ = 2 e lá todos aparecem — por isso o valor é **2<sup>ρ</sup>**.

**Por que é admissível (Teorema 1):** cada seed contado como ausente realmente obriga o caminho a ter uma edição (≥ ed) ou uma recombinação (≥ ρ, supondo ρ ≥ ed) dentro daquele trecho da query.

**Fraqueza:** só pergunta *“o seed aparece em algum lugar de λ(p)?”*. Ignora **a ordem e a posição**. Em p1 os seeds 4 e 5 aparecem *no começo* do haplótipo, antes dos seeds 0–3; um alinhamento não pode voltar para trás para usá-los, mas h<sub>s</sub> conta como se pudesse e prevê custo **0** para p1 em todos os seeds.

## 4. h<sub>c</sub> — heurística de encadeamento (Eq. 3)

Mesma recorrência, mas um seed só é considerado “grátis” se pertencer à **cadeia mais longa** C<sub>k</sub>(p, Q): uma sequência de matches que avança **ao mesmo tempo** na query e no haplótipo, sem se sobrepor:

> ⟨u₁, i₁⟩ ≺ ⟨u₂, i₂⟩ ⟺ u₁ + k − 1 < u₂ e i₁ < i₂

(é uma variante da maior subsequência crescente, LIS). Na Fig. 2:

- p1: cadeia = {0, 1, 2, 3}; os matches 4 e 5 ficam fora (estão antes, à esquerda) → h<sub>c</sub> cobra por eles: d<sub>c</sub>(p1, 0) = **2**, enquanto d<sub>s</sub>(p1, 0) = 0;
- p2: cadeia = {4, 5}; faltam 1, 2 e 3 → 3 (ficar) contra ρ + d<sub>c</sub>(p1, 1) = 2 + 2 = 4 (trocar) → **3**.

O gráfico “Estimativas ao longo do caminho encontrado” mostra a diferença: o custo real restante h\* começa em 6; h<sub>s</sub> fica colado no 0 durante todo o caminho, enquanto h<sub>c</sub> começa em 2 — mais perto da verdade, portanto mais poda.

## 5. Efeito na busca

Mesmo read (mosaico h1 → h2 → h3 com R = 2), as três buscas acham o custo ótimo 4, mas exploram quantidades muito diferentes de *G<sub>A</sub>* (cada bloco é um par haplótipo × número de recombinações; a linha verde é o caminho ótimo e as tracejadas laranja são as recombinações):

![Exploração comparada](img/04_exploracao_comparada.png)

*[abrir no visualizador](../index.html?preset=mosaic&tab=cmp)* — a aba **Comparação** gera essa tabela para qualquer modelo.

## 6. Por que h<sub>c</sub> não tem garantia

A cadeia é **uma única escolha global** para todo o haplótipo, feita antes da busca. Para um estado no meio do alinhamento, o caminho ótimo pode usar matches que a cadeia descartou. Contraexemplo encontrado com o visualizador:

- Q = AGA·TAT·ATC (k = 3), λ(p) = AGATATC.
- TAT ocorre em u = 3 e ATC em u = 4: eles **se sobrepõem** (3 + 2 < 4 é falso), então não cabem na mesma cadeia. A cadeia fica {0, 1} e o seed 2 é cobrado: d<sub>c</sub>(p, 1) = 1.
- Mas no estado (v = 1[2], j = 5) — AGATA já alinhado contra AGA, com 2 inserções — o resto da query, TATC, casa **exatamente** com o resto do grafo: h\* = 0 < h<sub>c</sub> = 1.

![Contraexemplo](img/03_contraexemplo_hc.png)

*[abrir no visualizador](../index.html?preset=hcover&tab=heur&adm=1)*

Neste caso a superestimativa não muda a resposta final (custo 2 continua ótimo), e é isso que o artigo observa na prática: no HLA, h<sub>c</sub> errou por uma edição em um único read, sendo muito mais rápida (até ~41× no SARS-CoV-2).

## 7. Resumo

| | h<sub>s</sub> (seeding) | h<sub>c</sub> (chaining) |
|---|---|---|
| seed é “grátis” se… | aparece em algum lugar de λ(p) | está na cadeia mais longa de p |
| considera ordem/posição | não | sim (posições e índices crescentes, sem sobreposição) |
| admissível | sim (Teorema 1, com ρ ≥ ed) | não provado; há contraexemplos |
| estimativa | frouxa (muito 0) | mais justa |
| uso no artigo | referência | padrão em todos os experimentos |

Em ambas: h(v, j, p, r) = d(p, ⌊j/k⌋), uma tabela |P| × S calculada uma vez; a recombinação entra com custo ρ, mas sem limitar o número de trocas a R.
