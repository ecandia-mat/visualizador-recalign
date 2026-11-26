/* RecAlign Visualizer — modelos de exemplo */
window.RA = window.RA || {};
(function (RA) {
  'use strict';
  const mutate = (s, positions) => {
    const a = s.split('');
    positions.forEach((p) => { const i = 'ACGT'.indexOf(a[p]); a[p] = 'ACGT'[(i + 2) % 4]; });
    return a.join('');
  };

  RA.PRESETS = [
    {
      id: 'fig1',
      name: 'Fig. 1 do artigo (Q = TATCG)',
      note: 'Grafo canônico da Fig. 1: dois haplótipos (TAATAA e TCCTCC) que se encontram no T central (switch node). Com ρ = 0,5 o caminho ótimo recombina nesse T, como na figura; com ρ ≥ 1 há empate com alinhamentos sem recombinação. Experimente mudar ρ.',
      build() {
        const m = new RA.Model();
        ['T', 'A', 'A', 'C', 'C', 'T', 'A', 'A', 'C', 'C'].forEach((c, i) => m.addNode(c, 0, 0, i + 1));
        m.addHap('hap_azul', ['1', '2', '3', '6', '7', '8'], '#1d4ed8');
        m.addHap('hap_laranja', ['1', '4', '5', '6', '9', '10'], '#ea580c');
        m.layout();
        return m;
      },
      params: { Q: 'TATCG', k: 2, rho: 0.5, R: 1, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
    },
    {
      id: 'fig2',
      name: 'Fig. 2 — h_s vs h_c',
      note: 'Instância da Fig. 2: Q tem 6 seeds (k = 3). λ(p1) contém todos, mas os seeds 4 e 5 aparecem antes de 0–3 e não podem ser encadeados; λ(p2) contém só 4 e 5. Veja a aba Heurísticas: h_s prevê custo 0 em p1, h_c cobra os seeds fora da cadeia. ρ = 2, ed = 1.',
      build() {
        const m = new RA.Model();
        m.addNode('G', 0, 0, 1);
        m.addNode('GGTTCCACGTTAGCACAT', 0, 0, 2);
        m.addNode('GGTAAATCC', 0, 0, 3);
        m.addNode('A', 0, 0, 4);
        m.addHap('p1', ['1', '2', '4']);
        m.addHap('p2', ['1', '3', '4']);
        m.layout();
        return m;
      },
      params: { Q: 'ACGTTAGCACATGGTTCC', k: 3, rho: 2, R: 1, mis: 1, indel: 1, mode: 'semi', heur: 'chain', skip: false, tab: 'heur' },
    },
    {
      id: 'hcover',
      name: 'Contraexemplo: h_c superestima',
      note: 'Q = AGA·TAT·ATC (k = 3) contra λ(p) = AGATATC. Os matches do seed 1 (TAT em u=3) e do seed 2 (ATC em u=4) se sobrepõem, então não podem estar na mesma cadeia: C_k(p,Q) = {seed 0, seed 1} e h_c cobra 1 pelo seed 2. Mas a partir de estados no meio do seed 1 o resto da query (…TATC) casa exatamente com o grafo: h* = 0 < h_c = 1. Clique em “Verificar admissibilidade”.',
      build() {
        const m = new RA.Model();
        m.addNode('AGA', 0, 0, 1); m.addNode('TATC', 0, 0, 2);
        m.addHap('p', ['1', '2']);
        m.layout();
        return m;
      },
      params: { Q: 'AGATATATC', k: 3, rho: 2, R: 0, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false, tab: 'heur' },
    },
    {
      id: 'snp',
      name: 'SNPs + read recombinante (1 recombinação)',
      note: 'Três haplótipos construídos a partir de um MSA (SNPs e uma deleção). A query é h1 até a posição 19 e h2 depois, com um erro de sequenciamento. Sem recombinação (R = 0) o custo é 4; com R = 1 o ótimo é ρ + 1 = 3.',
      build() {
        const h1 = 'ACGTTGCAAGTCCGATAGGCTTACGATCGGATCCATGCA';
        const h2 = 'ACGTAGCCAGTCCGTTAGGCTTACCATCGGATGCATTCA';
        const h3 = 'ACGTTGCAGGTCCGATAGGCTAACGATCG--TCCATGCA';
        return RA.Model.fromMSA(`>h1\n${h1}\n>h2\n${h2}\n>h3\n${h3}\n`, true);
      },
      params: { Q: 'ACGTTGCAAGACCGATAGGCTTACCATCGGATGCATTCA', k: 4, rho: 2, R: 1, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
    },
    {
      id: 'mosaic',
      name: 'Mosaico h1 → h2 → h3 (2 recombinações)',
      note: 'Query formada por h1[0..14] + h2[15..29] + h3[30..44]. Com R = 0 o custo ótimo é 6, com R = 1 é 5 e só com R = 2 chega a 2ρ = 4 — o efeito de R discutido no Experimento 4. Use a aba Comparação para varrer ρ × R.',
      build() {
        const B = 'ATGCGTACGTTAGCCATGACGTTACGGATCCTAGCATGCAAGTCA';
        const h2 = mutate(B, [2, 6, 9, 17, 22, 27, 33, 40]);
        const h3 = mutate(B, [5, 11, 13, 20, 25, 31, 36, 43]);
        const m = RA.Model.fromMSA(`>h1\n${B}\n>h2\n${h2}\n>h3\n${h3}\n`, true);
        RA._mosaicQ = B.slice(0, 15) + h2.slice(15, 30) + h3.slice(30);
        return m;
      },
      params: { Q: null, k: 4, rho: 2, R: 2, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
      queryFn: () => RA._mosaicQ,
    },
    {
      id: 'cycle',
      name: 'Ciclo: haplótipo como walk (repetição)',
      note: 'O haplótipo hap_rep percorre o nó 2 duas vezes (2 → 3 → 2), formando um ciclo. O RecAlign desenrola cada haplótipo na sequência de ocorrências dos vértices, então o grafo não precisa ser acíclico.',
      build() {
        const m = new RA.Model();
        m.addNode('ACG', 0, 0, 1); m.addNode('TTGA', 0, 0, 2); m.addNode('CA', 0, 0, 3); m.addNode('GGT', 0, 0, 4); m.addNode('C', 0, 0, 5);
        m.addHap('hap_rep', ['1', '2', '3', '2', '4']);
        m.addHap('hap_simples', ['1', '5', '2', '4']);
        m.layout();
        return m;
      },
      params: { Q: 'ACGTTGACATTGTGGT', k: 3, rho: 2, R: 1, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
    },
    {
      id: 'orient',
      name: 'Orientação reversa (nó percorrido em −)',
      note: 'hap_inv percorre o nó 2 na orientação reversa (2−), contribuindo o complemento reverso GATCC do rótulo GGATC. A recombinação só acontece em vértices percorridos na mesma orientação.',
      build() {
        const m = new RA.Model();
        m.addNode('ACGT', 0, 0, 1); m.addNode('GGATC', 0, 0, 2); m.addNode('TTA', 0, 0, 3);
        m.addHap('hap_fwd', [{ node: '1', o: '+' }, { node: '2', o: '+' }, { node: '3', o: '+' }]);
        m.addHap('hap_inv', [{ node: '1', o: '+' }, { node: '2', o: '-' }, { node: '3', o: '+' }]);
        m.layout();
        return m;
      },
      params: { Q: 'ACGTGATCCTTA', k: 3, rho: 2, R: 1, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
    },
    {
      id: 'big',
      name: 'Grafo maior: 5 haplótipos, read simulado (3% erro)',
      note: 'Grafo com 5 haplótipos de ~120 bp gerado aleatoriamente com SNPs e indels. A query foi simulada com 2 recombinações e 3% de erro. Bom para comparar a fração explorada de G_A por Dijkstra, h_s e h_c.',
      build() {
        const rnd = RA.rng(2026);
        const base = Array.from({ length: 120 }, () => 'ACGT'[Math.floor(rnd() * 4)]).join('');
        const seqs = [base];
        for (let h = 1; h < 5; h++) {
          const a = base.split('');
          for (let i = 0; i < a.length; i++) {
            const t = rnd();
            if (t < 0.06) a[i] = 'ACGT'[('ACGT'.indexOf(a[i]) + 1 + Math.floor(rnd() * 3)) % 4];
            else if (t < 0.075) a[i] = '-';
          }
          seqs.push(a.join(''));
        }
        const m = RA.Model.fromMSA(seqs.map((s, i) => `>h${i + 1}\n${s}`).join('\n'), true);
        const sim = RA.simulateRead(m, { recs: 2, err: 0.03, seed: 11, startHap: 0 });
        RA._bigQ = sim.query;
        RA._bigTruth = sim;
        return m;
      },
      params: { Q: null, k: 6, rho: 2, R: 2, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
      queryFn: () => RA._bigQ,
      truthFn: () => RA._bigTruth,
    },
    {
      id: 'empty',
      name: 'Grafo vazio (criar do zero)',
      note: 'Crie nós com duplo clique, ligue-os arrastando a partir da bolinha à direita e defina haplótipos com a ferramenta Traçar.',
      build() { return new RA.Model(); },
      params: { Q: 'ACGT', k: 2, rho: 2, R: 1, mis: 1, indel: 1, mode: 'global', heur: 'chain', skip: false },
    },
  ];
})(window.RA);
