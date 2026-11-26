# RecAlign Visualizer

Visualizador interativo do **RecAlign**, o alinhador sequência-grafo ciente de recombinações baseado em A\*:

> D. C. Monti, B. Riccardi, J. Sirén, P. Bonizzoni, G. Della Vedova, R. Rizzi.
> *Faster and accurate recombination-aware sequence-to-graph aligner.* BMC Bioinformatics (2026).
> doi:[10.1186/s12859-026-06640-8](https://doi.org/10.1186/s12859-026-06640-8) · código: [AlgoLab/RecGraph@a_star](https://github.com/AlgoLab/RecGraph/tree/a_star)

O site é estático (HTML + CSS + JavaScript puro, sem build e sem dependências) e roda direto no GitHub Pages.

Guia ilustrado das heurísticas h<sub>s</sub> e h<sub>c</sub>: [docs/heuristicas.md](docs/heuristicas.md).

![Exploração comparada](docs/img/04_exploracao_comparada.png)

## Publicar no GitHub Pages

1. Crie um repositório e envie o conteúdo desta pasta (`index.html`, `css/`, `js/`, `README.md`, `.nojekyll`).
2. Em **Settings → Pages**, escolha *Deploy from a branch*, branch `main`, pasta `/ (root)`.
3. O site fica em `https://<usuario>.github.io/<repositorio>/`.

Para rodar localmente basta abrir `index.html` no navegador, ou servir a pasta:

```bash
python -m http.server 8000
```

## O que dá para fazer

**Criar e editar modelos**
- Editor de grafo de variação: duplo clique cria nó, arrastar da bolinha conecta, `Delete` remove, `Ctrl+Z`/`Ctrl+Y` desfaz/refaz, layout automático em camadas, zoom e arraste.
- Haplótipos como caminhos ou *walks* (podem repetir nós/ciclos) e com orientação (`1+ 2- 3+` ou `>1<2>3`); ferramenta **Traçar** para montá-los clicando nos nós.
- **MSA → grafo**: constrói um grafo de variação canônico a partir de sequências alinhadas, com compactação opcional em unitigs.
- **Simular read**: mosaico de haplótipos com *R* recombinações e taxa de erro (substituições, inserções e deleções), como nos experimentos do artigo; a verdade simulada aparece ao lado do resultado.
- Importação e exportação em **GFA** (linhas `S`, `L`, `P` e `W`) e JSON; exportação do alinhamento em **GAF**, do grafo em SVG e da matriz em PNG; link compartilhável com o modelo embutido.
- Parâmetros de URL para abrir um estado específico, por exemplo `?preset=fig2&tab=heur`, `?preset=mosaic&tab=matrix&heur=seed&t=40` (também `R`, `rho`, `k`, `skip`, `mval`, `adm=1`, `capture=1`).
- Modelos prontos: Fig. 1 e Fig. 2 do artigo, contraexemplo em que h<sub>c</sub> superestima, SNPs com read recombinante, mosaico com 2 recombinações, ciclo, orientação reversa e um grafo maior simulado.

**Analisar o algoritmo**
- Execução do A\* passo a passo (reproduzir, pausar, avançar, voltar, velocidade), com o estado extraído, *g*, *h*, *f* e cada sucessor gerado (match, mismatch, inserção, deleção, recombinação/ρ-edge, salto em seed match).
- **Fronteira *F*** (fila de prioridade) a cada passo.
- **Grafo de alinhamento *G<sub>A</sub>*** desenhado como matrizes *M[v,i,p,r]*, um bloco por haplótipo *p* e camada *r*: estados explorados, fronteira, caminho ótimo e ρ-edges entre camadas; clique numa célula para ver o caminho até ela.
- **Matriz exata**: Dijkstra exaustivo para a recorrência (Eq. 1) e para o custo real até o alvo *h\**.
- **Heurísticas**: seeds, *(k,p)*-matches, cadeia mais longa *C<sub>k</sub>(p,Q)* e as tabelas *d<sub>s</sub>* (Eq. 2) e *d<sub>c</sub>* (Eq. 3), reproduzindo a Fig. 2; verificação de admissibilidade (*h ≤ h\**).
- **Alinhamento**: colunas grafo/query, mosaico de haplótipos, pontos de recombinação, CIGAR, caminho e linha GAF.
- **Comparação**: Dijkstra × *h<sub>s</sub>* × *h<sub>c</sub>* (com e sem as otimizações da implementação) e varredura ρ × R.
- Aba **Teoria** com as definições, a recorrência, o A\*, as heurísticas e as diferenças em relação ao código Rust.

## Modelo implementado

- Estado *(v, i, p, r)*: último caractere consumido do haplótipo *p* (desenrolado caractere a caractere), *i* caracteres da query consumidos, *r* recombinações usadas.
- Movimentos: match/mismatch, deleção (só grafo), inserção (só query) e recombinação para outro haplótipo que passa pelo mesmo vértice (mesmo nó, offset e orientação) com custo ρ, se *r < R*.
- Modo global (fonte → sorvedouro) e semiglobal (mapeamento de reads).
- *h(v,j,p,r) = d(p, ⌊j/k⌋)*, com *d* calculado pela Eq. 2 (*h<sub>s</sub>*) ou Eq. 3 (*h<sub>c</sub>*).
- Otimizações opcionais da seção *Implementation*: salto de custo 0 ao longo de um seed match encadeado e penalização (+ed) depois de usá-lo. Diferente do código original, o salto é um sucessor **extra** (os movimentos normais continuam disponíveis).

## Estrutura

```
index.html          interface
css/style.css       estilos (tema claro/escuro)
js/model.js         grafo, GFA, MSA, layout, simulador
js/algorithm.js     instância, heurísticas, A*, Dijkstra exato, GAF
js/graphview.js     editor/visualizador SVG do grafo
js/matrixview.js    visualização do grafo de alinhamento (canvas)
js/panels.js        painéis de passo, fila, heurísticas, alinhamento, comparação, teoria
js/presets.js       modelos de exemplo
js/app.js           estado, reprodução, persistência e eventos
```
