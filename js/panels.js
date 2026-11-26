/* RecAlign Visualizer — painéis: passo, fila, heurísticas, alinhamento, comparação, log, teoria */
window.RA = window.RA || {};
(function (RA) {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const fmt = (x) => (x === undefined || x === null ? '—' : !isFinite(x) ? '∞' : Math.round(x * 100) / 100);
  RA.esc = esc; RA.fmt = fmt;
  const SEED_COLORS = ['#b8d8ea', '#f7e0a3', '#b9e4cf', '#f2c6dc', '#cde3f6', '#f6cdb3', '#d9d2f3', '#e5efb8', '#f4d0c8', '#c7ecec'];
  const SEED_STROKE = ['#4b8db5', '#c39a2c', '#3c9a70', '#b85a88', '#4f88c0', '#c46f3e', '#7a68c4', '#8ea23a', '#b5624f', '#3c9a9a'];
  RA.SEED_COLORS = SEED_COLORS;

  const TYPE = {
    M: ['match', 'avança em p e em Q com caracteres iguais'],
    X: ['mismatch', 'avança em p e em Q com caracteres diferentes'],
    D: ['deleção', 'consome um caractere do grafo sem consumir Q'],
    I: ['inserção', 'consome um caractere de Q sem avançar no grafo'],
    R: ['recombinação (ρ-edge)', 'troca de haplótipo no mesmo vértice (switch node)'],
    S: ['salto no seed match', 'percorre um seed match encadeado com custo 0'],
    src: ['início', 'aresta ŝ → estado inicial'],
  };
  RA.TYPE = TYPE;
  const STATUS = { new: 'novo na fronteira', improved: 'g melhorado', worse: 'ignorado (g pior)', equal: 'ignorado (g igual)' };

  /* descrição de um estado (v,i,p,r) */
  RA.stateLabel = function (inst, key, html = true) {
    const d = inst.dec(key);
    const h = inst.haps[d.p];
    let v;
    if (d.u < 0) v = 's';
    else { const c = h.chars[d.u]; v = `${c.node}${c.o === '-' ? '⁻' : ''}[${c.off}]`; }
    if (!html) return `(v=${v}, i=${d.i}, p=${h.name}, r=${d.r})`;
    return `(<b>v</b>=${esc(v)}, <b>i</b>=${d.i}, <b>p</b>=<span style="color:${h.color};font-weight:600">${esc(h.name)}</span>, <b>r</b>=${d.r})`;
  };

  /* ---------- painel do passo atual ---------- */
  RA.renderStep = function (app) {
    const box = document.getElementById('step-detail');
    const res = app.result;
    if (!res) {
      box.innerHTML = `<div class="empty">
        <h3>Nenhuma execução ainda</h3>
        <p>Monte um grafo (ou escolha um modelo), defina a query <i>Q</i> e clique em <b>Executar A*</b>. Depois navegue pelos passos com a barra de reprodução ou as setas ← →.</p>
        <p class="muted">Cada passo extrai da fronteira <i>F</i> o estado com menor <i>f = g + h</i>, move-o para o conjunto explorado <i>E</i> e gera seus sucessores pela recorrência (1).</p></div>`;
      return;
    }
    const inst = res.inst;
    const t = app.t;
    if (t === 0) {
      const nInit = [...res.openedAt.values()].filter((x) => x === 0).length;
      box.innerHTML = `<h3>Inicialização</h3>
        <p>A fonte ŝ é ligada com custo 0 a ${nInit} estado(s) inicial(is) ${res.opts.mode === 'semi' ? '(modo semiglobal: <i>(v,0,p,0)</i> para todo vértice de todo haplótipo)' : '<i>(s,0,p,0)</i>, um por haplótipo'}.
        Cada um entra na fronteira com prioridade <i>f = 0 + h(p,0)</i>.</p>
        <p class="muted">|V<sub>A</sub>| = Σ<sub>p</sub>(|λ(p)|+1)·(|Q|+1)·(R+1) = <b>${res.totalStates.toLocaleString('pt-BR')}</b> estados possíveis.</p>`;
      return;
    }
    const st = res.steps[t - 1];
    if (!st) { box.innerHTML = '<p class="muted">Passo não gravado (limite de passos gravados atingido).</p>'; return; }
    const d = inst.dec(st.key);
    const h = inst.haps[d.p];
    const ch = d.u >= 0 ? h.chars[d.u].ch : 'ε';
    let html = `<div class="step-title"><span class="badge">passo ${t}</span> Extraído de <i>F</i>: ${RA.stateLabel(inst, st.key)}</div>
      <div class="kv">
        <div><span>g</span><b>${fmt(st.g)}</b></div><div><span>h</span><b>${fmt(st.h)}</b></div><div><span>f = g + h</span><b>${fmt(st.f)}</b></div><div><span>|F| restante</span><b>${st.qsize}</b></div>
      </div>
      <p class="muted">Alinhado até aqui: <span class="mono">Q[1:${d.i}] = ${esc(inst.Q.slice(0, d.i)) || 'ε'}</span> contra um prefixo de <span style="color:${h.color}">${esc(h.name)}</span> terminando no caractere <span class="mono">${esc(ch)}</span>${d.u >= 0 ? ` (nó ${h.chars[d.u].node})` : ''}. Próximo caractere da query: <span class="mono">${d.i < inst.n ? inst.Q[d.i] : '— (query consumida)'}</span>.</p>`;
    if (st.target) {
      html += `<div class="callout ok"><b>Alvo atingido.</b> O estado tem <i>i = |Q|</i>${res.opts.mode === 'semi' ? '' : ' e está no último vértice do haplótipo (sorvedouro t)'}; o A* para aqui, pois <i>t̂</i> é extraído com custo ${fmt(st.g)}.</div>`;
    }
    if (st.penalty) {
      html += `<div class="callout warn">Seed match ⟨${d.u + 1}, ${st.penalty.seed}⟩ da cadeia de ${esc(inst.haps[st.penalty.p].name)} usado: ele é removido de C<sub>k</sub>(p,Q) e h(p,l) aumenta em ed para todo l &lt; ${st.penalty.seed}.</div>`;
    }
    if (st.succ.length) {
      html += '<table class="succ"><thead><tr><th>movimento</th><th>sucessor</th><th>custo</th><th>g</th><th>h</th><th>f</th><th>status</th></tr></thead><tbody>';
      st.succ.forEach((s) => {
        const tp = TYPE[s.type];
        html += `<tr class="st-${s.status}" data-key="${s.key}"><td><span class="mv mv-${s.type}">${s.type}</span> ${tp[0]}</td><td>${RA.stateLabel(inst, s.key)}</td><td>${fmt(s.cost)}</td><td>${fmt(s.g)}</td><td>${fmt(s.h)}</td><td><b>${fmt(s.g + s.h)}</b></td><td>${STATUS[s.status] || s.status}</td></tr>`;
      });
      html += '</tbody></table>';
    } else if (!st.target) html += '<p class="muted">Sem sucessores (fim do haplótipo e da query).</p>';
    box.innerHTML = html;
    box.querySelectorAll('tr[data-key]').forEach((tr) => tr.addEventListener('click', () => app.selectState(+tr.dataset.key)));
  };

  /* ---------- fila de prioridade ---------- */
  RA.renderQueue = function (app) {
    const box = document.getElementById('queue');
    const cnt = document.getElementById('queue-count');
    const res = app.result;
    if (!res) { box.innerHTML = ''; cnt.textContent = ''; return; }
    const inst = res.inst, t = app.t;
    const items = [];
    res.openedAt.forEach((op, key) => {
      if (op > t) return;
      const c = res.closedAt.get(key);
      if (c !== undefined && c <= t) return;
      const g = app.matrix.gAt(key, t);
      const h = res.hAt.get(key) || 0;
      items.push({ key, g, h, f: g + h });
    });
    items.sort((a, b) => a.f - b.f || a.h - b.h);
    cnt.textContent = items.length + ' estados';
    const top = items.slice(0, 80);
    let html = '<table class="qtab"><thead><tr><th>#</th><th>estado</th><th>g</th><th>h</th><th>f</th></tr></thead><tbody>';
    top.forEach((x, k) => {
      html += `<tr data-key="${x.key}" class="${k === 0 ? 'next' : ''}"><td>${k + 1}</td><td>${RA.stateLabel(inst, x.key)}</td><td>${fmt(x.g)}</td><td>${fmt(x.h)}</td><td><b>${fmt(x.f)}</b></td></tr>`;
    });
    html += '</tbody></table>';
    if (items.length > top.length) html += `<p class="muted small">… e mais ${items.length - top.length} estados.</p>`;
    if (!items.length) html = '<p class="muted">Fronteira vazia.</p>';
    box.innerHTML = html;
    box.querySelectorAll('tr[data-key]').forEach((tr) => tr.addEventListener('click', () => app.selectState(+tr.dataset.key)));
  };

  /* ---------- heurísticas (Fig. 2) ---------- */
  RA.renderHeuristic = function (app) {
    const box = document.getElementById('heur');
    const inst = app.instance();
    if (!inst || !inst.P) { box.innerHTML = '<p class="muted pad">Defina haplótipos e uma query.</p>'; return; }
    const prm = app.params();
    const ed = Math.min(prm.mis, prm.indel);
    const H = RA.computeHeuristic(inst, prm.k, prm.rho, ed);
    app.lastH = H;
    const { S, k } = H;
    const n = inst.n;
    const maxLen = Math.max(n, ...inst.haps.map((h) => h.str.length));
    const cw = Math.max(5, Math.min(18, 900 / Math.max(1, maxLen)));
    const left = 90;
    const rowH = 46;
    const W = left + maxLen * cw + 30;
    let y = 24;
    let svg = '';
    const txt = cw >= 10;
    // Q
    svg += `<text x="8" y="${y + 20}" class="h-lab">Q</text>`;
    for (let i = 0; i < n; i++) {
      const s = Math.floor(i / k);
      const inSeed = s < S;
      svg += `<rect x="${left + i * cw}" y="${y}" width="${cw}" height="30" fill="${inSeed ? SEED_COLORS[s % 10] : 'var(--panel-2)'}" stroke="${inSeed ? SEED_STROKE[s % 10] : 'var(--line)'}" stroke-width="${i % k === 0 && inSeed ? 1.4 : 0.4}"/>`;
      if (txt) svg += `<text x="${left + i * cw + cw / 2}" y="${y + 20}" class="h-ch">${inst.Q[i]}</text>`;
    }
    for (let s = 0; s < S; s++) svg += `<text x="${left + (s * k + k / 2) * cw}" y="${y - 6}" class="h-idx">${s}</text>`;
    y += 56;
    // haplótipos
    inst.haps.forEach((h, p) => {
      const L = h.str.length;
      svg += `<text x="8" y="${y + 20}" class="h-lab" fill="${h.color}">${esc(h.name.length > 10 ? h.name.slice(0, 9) + '…' : h.name)}</text>`;
      // trilha: λ(p) no meio, matches fora da cadeia acima (tracejados), matches da cadeia sobre a trilha
      const ty = y + 14;
      svg += `<rect x="${left}" y="${ty}" width="${L * cw}" height="22" rx="3" fill="var(--panel-2)" stroke="${h.color}" stroke-opacity=".5"/>`;
      H.matches[p].forEach((m) => {
        const x = left + m.u * cw;
        if (m.chained) {
          svg += `<rect x="${x + 0.5}" y="${ty}" width="${k * cw - 1}" height="22" rx="3" fill="${SEED_COLORS[m.i % 10]}" stroke="${SEED_STROKE[m.i % 10]}" stroke-width="1.4"><title>⟨u=${m.u}, i=${m.i}⟩ ∈ cadeia C_k</title></rect>`;
        } else {
          svg += `<rect x="${x + 1}" y="${ty - 13}" width="${k * cw - 2}" height="10" rx="2" fill="${SEED_COLORS[m.i % 10]}" fill-opacity=".55" stroke="${SEED_STROKE[m.i % 10]}" stroke-dasharray="3 2"><title>⟨u=${m.u}, i=${m.i}⟩ ∈ M_k mas fora da cadeia mais longa</title></rect>`;
          svg += `<text x="${x + (k * cw) / 2}" y="${ty - 5}" class="h-sidx small">${m.i}</text>`;
        }
      });
      const onChain = new Array(L).fill(false);
      H.chains[p].forEach((m) => { for (let q = 0; q < k; q++) onChain[m.u + q] = true; });
      if (txt) for (let u = 0; u < L; u++) svg += `<text x="${left + u * cw + cw / 2}" y="${ty + 15}" class="h-ch${onChain[u] ? '' : ' plain'}">${h.str[u]}</text>`;
      const ch = H.chains[p];
      ch.forEach((m) => { svg += `<text x="${left + (m.u + k / 2) * cw}" y="${ty + 34}" class="h-sidx">${m.i}</text>`; });
      for (let a = 1; a < ch.length; a++) {
        const x1 = left + (ch[a - 1].u + k / 2) * cw + 6, x2 = left + (ch[a].u + k / 2) * cw - 6;
        svg += `<path d="M${x1},${ty + 30} L${x2},${ty + 30}" class="h-arrow" marker-end="url(#harr)"/>`;
      }
      y += rowH + 14;
    });
    const fig = `<svg class="heur-svg" width="${W}" height="${y + 6}" viewBox="0 0 ${W} ${y + 6}"><defs><marker id="harr" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0,0L10,5L0,10z" fill="var(--text)"/></marker></defs>${svg}</svg>`;

    // tabelas
    const dyn = app.result && app.result.opts.skip && app.result.penalties.length ? dynTable(app, H) : null;
    const table = (title, D, choice, has, sub) => {
      let mx = 0;
      D.forEach((r) => r.forEach((v) => { mx = Math.max(mx, v); }));
      let t = `<div class="htab"><div class="htab-title">${title}</div><table><thead><tr><th>${sub}</th>`;
      for (let i = 0; i < S; i++) t += `<th style="background:${SEED_COLORS[i % 10]};color:#1e293b">${i}</th>`;
      t += '</tr></thead><tbody>';
      D.forEach((row, p) => {
        t += `<tr><th style="color:${inst.haps[p].color}">${esc(inst.haps[p].name)}</th>`;
        row.forEach((v, i) => {
          const a = mx ? v / mx : 0;
          const c = choice ? choice[p][i] : '';
          const why = !c ? 'caso base d(p, S−1) = 0' : c === 'match' ? `seed ${i + 1} tem match ⇒ d(p,${i}) = d(p,${i + 1})` : c === 'edit' ? `seed ${i + 1} sem match ⇒ ed + d(p,${i + 1})` : `recombinar para ${inst.haps[+c.split(':')[1]].name}: ρ + d(p',${i + 1})`;
          t += `<td style="background:rgba(37,99,235,${0.08 + a * 0.6});color:${a > 0.55 ? '#fff' : 'inherit'}" title="${esc(why)}">${fmt(v)}${c.startsWith('rec') ? '<sup>ρ</sup>' : ''}</td>`;
        });
        t += '</tr>';
      });
      t += '</tbody></table></div>';
      return t;
    };
    let html = `<div class="heur-head">
      <div><h3>Seeds, matches e cadeias</h3>
      <p class="muted">Q é dividida em S = ⌊|Q|/k⌋ = <b>${S}</b> seeds de tamanho k = ${k}. Abaixo, cada bloco num haplótipo é um <i>(k,p)-match</i> exato ⟨u,i⟩ ∈ M<sub>k</sub>(p,Q), na posição u de λ(p). Blocos sólidos ligados por setas formam a cadeia mais longa C<sub>k</sub>(p,Q) (ordem ≺: u₁+k−1 &lt; u₂ e i₁ &lt; i₂); blocos pálidos e tracejados estão em M<sub>k</sub> mas fora da cadeia.</p></div>
      <div class="heur-params">ρ = ${fmt(prm.rho)} · ed = ${fmt(ed)}${prm.rho < ed ? ' <span class="warn-txt">(ρ &lt; ed: a prova do Teorema 1 supõe ρ ≥ ed)</span>' : ''}</div>
    </div>
    <div class="fig-scroll">${fig}</div>
    <p class="muted">Os valores abaixo são d(p,i): coluna i = estimativa usada em todo estado (v,j,p,r) com ⌊j/k⌋ = i, ou seja, enquanto a próxima posição da query cai no seed i. Passe o mouse para ver qual caso da recorrência foi escolhido.</p>
    <div class="htabs">
      ${table('h<sub>s</sub> — seeding (Eq. 2)', H.ds, H.dsChoice, H.hasM, 'p \\ i')}
      ${table('h<sub>c</sub> — chaining (Eq. 3)', H.dc, H.dcChoice, H.hasC, 'p \\ i')}
      ${dyn ? table(`h dinâmico no passo ${app.t} (após ${dyn.count} penalizações)`, dyn.D, null, null, 'p \\ i') : ''}
    </div>
    ${pathChart(app, H, prm)}
    <div class="adm">
      <button class="btn sm" id="btn-adm">Verificar admissibilidade (h ≤ h*)</button>
      <span class="muted">Calcula por Dijkstra reverso o custo real h* de cada estado até t̂ e conta violações de h<sub>s</sub> e h<sub>c</sub>.</span>
      <div id="adm-out"></div>
    </div>`;
    box.innerHTML = html;
    document.getElementById('btn-adm').addEventListener('click', () => {
      const out = document.getElementById('adm-out');
      const tot = inst.totalStates(prm.R);
      if (tot > 4e6) { out.innerHTML = '<p class="warn-txt">Instância grande demais para a verificação exaustiva (|V_A| &gt; 4 milhões).</p>'; return; }
      const o = { R: prm.R, rho: prm.rho, mis: prm.mis, indel: prm.indel, mode: prm.mode };
      const a = RA.checkAdmissible(inst, H, o, 'seed');
      const b = RA.checkAdmissible(inst, H, o, 'chain');
      const row = (nm, x) => `<tr><td>${nm}</td><td>${x.total.toLocaleString('pt-BR')}</td><td class="${x.viol ? 'bad' : 'good'}">${x.viol}</td><td>${fmt(x.maxOver)}</td><td>${fmt(x.meanGap)}</td></tr>`;
      const ex = (x, nm) => (x.examples.length ? `<div class="adm-ex"><b>${nm}</b> superestima em: ${x.examples.slice(0, 4).map((e) => `${RA.stateLabel(inst, e.key)} → h = ${fmt(e.h)} &gt; h* = ${fmt(e.hstar)}`).join('<br>')}</div>` : '');
      out.innerHTML = `<table class="cmp-tab"><thead><tr><th>heurística</th><th>estados alcançáveis</th><th>violações h &gt; h*</th><th>maior excesso</th><th>folga média h* − h</th></tr></thead><tbody>${row('h_s (seeding)', a)}${row('h_c (chaining)', b)}</tbody></table>
        ${ex(a, 'h_s')}${ex(b, 'h_c')}
        <p class="muted small">Folga menor = estimativa mais justa (mais poda). Violações em h_c são possíveis: o artigo não prova que h_c é limite inferior, mas mostra empiricamente que quase nunca muda o custo ótimo.</p>`;
    });
  };
  /* gráfico: h_s, h_c e o custo real restante h* ao longo do caminho ótimo encontrado */
  function pathChart(app, H, prm) {
    const res = app.result;
    if (!res || !res.alignment || res.inst.Q !== app.instance().Q) return '';
    const inst = res.inst;
    if (inst.totalStates(res.opts.R) > 2e6) return '';
    if (app._backFor !== res) {
      app._back = RA.exactCosts(inst, res.opts, true);
      app._backFor = res;
    }
    const back = app._back;
    const { k, S } = H;
    const pts = res.alignment.chain.map((key) => {
      const d = inst.dec(key);
      const s = Math.floor(d.i / k);
      return {
        d, type: res.ptype.get(key),
        hs: s < S ? H.ds[d.p][s] : 0,
        hc: s < S ? H.dc[d.p][s] : 0,
        hstar: back.get(key),
      };
    });
    const W = 820, Hh = 230, ml = 40, mr = 16, mt = 14, mb = 40;
    const N = pts.length;
    const ymax = Math.max(1, ...pts.map((p) => Math.max(p.hs, p.hc, p.hstar || 0)));
    const X = (x) => ml + (N > 1 ? (x / (N - 1)) * (W - ml - mr) : 0);
    const Y = (y) => mt + (1 - y / ymax) * (Hh - mt - mb);
    let svg = '';
    for (let y = 0; y <= ymax; y += Math.max(1, Math.ceil(ymax / 6))) {
      svg += `<line x1="${ml}" x2="${W - mr}" y1="${Y(y)}" y2="${Y(y)}" class="pc-grid"/><text x="${ml - 6}" y="${Y(y) + 4}" class="pc-ax" text-anchor="end">${y}</text>`;
    }
    // faixas dos seeds (pela posição da query)
    let lastSeed = -1;
    pts.forEach((p, x) => {
      const s = Math.floor(p.d.i / k);
      if (s !== lastSeed && s < S) {
        svg += `<line x1="${X(x)}" x2="${X(x)}" y1="${mt}" y2="${Hh - mb}" class="pc-seed"/><text x="${X(x) + 3}" y="${Hh - mb + 14}" class="pc-ax">seed ${s}</text>`;
        lastSeed = s;
      }
    });
    const step = (key, cls) => {
      let d = '';
      pts.forEach((p, x) => { d += (x ? `H${X(x)}V${Y(p[key])}` : `M${X(0)},${Y(p[key])}`); });
      return `<path d="${d}" class="${cls}"/>`;
    };
    svg += step('hstar', 'pc-hstar') + step('hc', 'pc-hc') + step('hs', 'pc-hs');
    pts.forEach((p, x) => {
      if (p.type === 'R') svg += `<circle cx="${X(x)}" cy="${Y(p.hstar)}" r="5" class="pc-rec"><title>recombinação</title></circle>`;
      if (p.hc > p.hstar + 1e-9) svg += `<circle cx="${X(x)}" cy="${Y(p.hc)}" r="5" class="pc-viol"><title>h_c &gt; h*</title></circle>`;
    });
    svg += `<text x="${(ml + W - mr) / 2}" y="${Hh - 6}" class="pc-ax" text-anchor="middle">estados do caminho ótimo (de ŝ até t̂), na ordem</text>`;
    return `<div class="pc-wrap"><div class="htab-title">Estimativas ao longo do caminho encontrado <span class="pc-leg"><i class="l-hstar"></i>h* (custo real restante) <i class="l-hc"></i>h<sub>c</sub> <i class="l-hs"></i>h<sub>s</sub> <i class="l-rec"></i>recombinação <i class="l-viol"></i>h<sub>c</sub> &gt; h*</span></div>
      <svg viewBox="0 0 ${W} ${Hh}" class="pc-svg">${svg}</svg>
      <p class="muted small">Quanto mais perto a curva de h fica de h* (sem ultrapassá-la), menos estados o A* precisa explorar. h<sub>s</sub> nunca passa de h*; h<sub>c</sub> costuma ficar mais perto, mas pode passar.</p></div>`;
  }
  function dynTable(app, H) {
    const D = (app.params().heur === 'seed' ? H.ds : H.dc).map((r) => r.slice());
    let count = 0;
    app.result.penalties.forEach((pn) => {
      if (pn.step > app.t) return;
      count++;
      for (let l = 0; l < pn.seed; l++) D[pn.p][l] += H.ed;
    });
    return { D, count };
  }

  /* ---------- alinhamento final ---------- */
  RA.renderAlignment = function (app) {
    const box = document.getElementById('aln');
    const res = app.result;
    if (!res) { box.innerHTML = '<p class="muted pad">Execute o alinhamento.</p>'; return; }
    if (!res.alignment) { box.innerHTML = `<p class="warn-txt pad">Nenhum alinhamento encontrado${res.hitLimit ? ' (limite de expansões atingido)' : ''}.</p>`; return; }
    const inst = res.inst, a = res.alignment;
    const o = res.opts;
    const editCost = a.nx * o.mis + (a.ni + a.nd) * o.indel;
    let cols = '';
    let recIdx = 0;
    a.cols.forEach((c, ci) => {
      while (recIdx < a.recs.length && a.recs[recIdx].col === ci) {
        const r = a.recs[recIdx++];
        cols += `<div class="acol rec" title="recombinação ${esc(r.from)} → ${esc(r.to)} no nó ${r.node}[${r.off}] (custo ρ)"><div class="ahap"></div><div>⇄</div><div class="aop">ρ</div><div></div></div>`;
      }
      const col = c.p != null ? inst.haps[c.p].color : 'transparent';
      cols += `<div class="acol op-${c.op === '=' ? 'm' : c.op}" title="${c.node ? 'nó ' + c.node : ''} · Q[${c.i + 1}]"><div class="ahap" style="background:${c.op === 'I' ? 'transparent' : col}"></div><div class="ag">${c.g}</div><div class="aop">${c.op === '=' ? '|' : c.op === 'X' ? '×' : c.op === 'I' ? 'I' : 'D'}</div><div class="aq">${c.q}</div></div>`;
    });
    const gaf = RA.gafLine(inst, app.model, a, 'query');
    const segs = a.segments.map((s) => `<span class="seg" style="border-color:${inst.haps[s.p].color};color:${inst.haps[s.p].color}">${esc(s.name)} <small>Q[${s.iFrom + 1}..${s.iTo}]</small></span>`).join('<span class="arrow">→</span>');
    let truth = '';
    if (app.truth && app.truth.query === inst.Q) {
      const T = app.truth;
      const tsegs = T.segs.map((s) => `<span class="seg" style="border-color:${(inst.haps.find((h) => h.name === s.hap) || {}).color};color:${(inst.haps.find((h) => h.name === s.hap) || {}).color}">${esc(s.hap)}</span>`).join('<span class="arrow">→</span>');
      truth = `<div class="truth"><b>Verdade da simulação:</b> ${tsegs} · ${T.truth.length} recombinação(ões) ${T.truth.map((b) => `${esc(b.from)}→${esc(b.to)} no nó ${b.node} (Q≈${b.qpos})`).join(', ')} · ${T.nerr} erro(s) inseridos</div>`;
    }
    box.innerHTML = `
      <div class="aln-cards">
        <div class="kcard"><span>custo total</span><b>${fmt(a.cost)}</b><small>= edição ${fmt(editCost)} + ${a.recs.length}·ρ (${fmt(a.recs.length * o.rho)})</small></div>
        <div class="kcard"><span>operações</span><b>${a.nm}= ${a.nx}X ${a.ni}I ${a.nd}D</b><small>matches, mismatches, inserções, deleções</small></div>
        <div class="kcard"><span>recombinações</span><b>${a.recs.length}</b><small>${a.recs.map((r) => `${esc(r.from)}→${esc(r.to)} @ nó ${r.node}`).join('; ') || 'nenhuma'}</small></div>
        <div class="kcard"><span>exploração</span><b>${(100 * res.expanded / res.totalStates).toFixed(2)}%</b><small>${res.expanded.toLocaleString('pt-BR')} de ${res.totalStates.toLocaleString('pt-BR')} estados de G_A</small></div>
      </div>
      <div class="segs">Mosaico de haplótipos: ${segs}</div>
      ${truth}
      <div class="aln-scroll"><div class="arows-lab"><div>hap</div><div>grafo</div><div></div><div>Q</div></div><div class="acols">${cols}</div></div>
      <div class="out-lines">
        <div><span>CIGAR (=/X)</span><code>${a.cigarEq || '*'}</code></div>
        <div><span>CIGAR (M)</span><code>${a.cigarM || '*'}</code></div>
        <div><span>caminho</span><code>${a.walk.map((w) => (w.o === '-' ? '<' : '>') + w.node).join('')}</code></div>
        <div><span>GAF</span><code class="wrap">${esc(gaf)}</code></div>
      </div>
      <p class="muted small">Convenção: grafo como referência — <b>I</b> = caractere só na query, <b>D</b> = caractere só no grafo. (A implementação original imprime o inverso no CIGAR do campo <code>@CO</code> e reporta recombinações como <code>pathId:nodeId:pos</code>; aqui usamos a tag <code>rc:Z:</code>.)</p>`;
  };

  /* ---------- comparação de métodos e varredura de parâmetros ---------- */
  RA.renderCompare = function (app) {
    const box = document.getElementById('cmp');
    if (box.dataset.ready) return;
    box.dataset.ready = '1';
    box.innerHTML = `
      <div class="cmp-head">
        <div><h3>Comparar estratégias de busca</h3><p class="muted">Roda Dijkstra (h = 0), A* com h<sub>s</sub>, A* com h<sub>c</sub> e as variantes com as otimizações da implementação, sobre o grafo e a query atuais — como no Experimento 1 do artigo.</p></div>
        <button class="btn primary" id="cmp-run">Executar comparação</button>
      </div>
      <div id="cmp-out"></div>
      <div class="cmp-head">
        <div><h3>Varredura ρ × R</h3><p class="muted">Impacto da penalidade e do limite de recombinações (Experimento 4): custo, recombinações usadas e estados expandidos com a heurística escolhida.</p></div>
        <div class="sweep-in">
          <label>ρ <input id="sw-rho" value="0.5, 1, 2, 4, 8"></label>
          <label>R até <input id="sw-R" type="number" value="3" min="0" max="6"></label>
          <button class="btn" id="sw-run">Varredura</button>
        </div>
      </div>
      <div id="sw-out"></div>`;
    document.getElementById('cmp-run').addEventListener('click', () => RA.runCompare(app));
    document.getElementById('sw-run').addEventListener('click', () => RA.runSweep(app));
  };
  RA.runCompare = function (app) {
    const out = document.getElementById('cmp-out');
    const inst = app.instance();
    if (!inst || !inst.P || !inst.n) { out.innerHTML = '<p class="warn-txt">Defina haplótipos e query.</p>'; return; }
    const prm = app.params();
    const ed = Math.min(prm.mis, prm.indel);
    const H = RA.computeHeuristic(inst, prm.k, prm.rho, ed);
    const base = { R: prm.R, rho: prm.rho, mis: prm.mis, indel: prm.indel, mode: prm.mode, record: false, maxExpand: prm.maxExpand };
    const variants = [
      ['Dijkstra (h = 0)', { heuristic: 'none', skip: false }],
      ['A* · h_s', { heuristic: 'seed', skip: false }],
      ['A* · h_s + otimizações', { heuristic: 'seed', skip: true }],
      ['A* · h_c', { heuristic: 'chain', skip: false }],
      ['A* · h_c + otimizações', { heuristic: 'chain', skip: true }],
    ];
    const rows = variants.map(([nm, v]) => {
      const r = RA.runSearch(inst, H, Object.assign({}, base, v));
      return { nm, r };
    });
    const opt = rows[0].r.alignment ? rows[0].r.alignment.cost : null;
    const maxE = Math.max(...rows.map((x) => x.r.expanded));
    let html = '<table class="cmp-tab"><thead><tr><th>método</th><th>custo</th><th>ótimo?</th><th>recomb.</th><th>expandidos</th><th>% de G_A</th><th>inserções em F</th><th>tempo</th><th></th></tr></thead><tbody>';
    rows.forEach(({ nm, r }) => {
      const c = r.alignment ? r.alignment.cost : null;
      const ok = c !== null && opt !== null && Math.abs(c - opt) < 1e-9;
      html += `<tr><td>${nm}</td><td>${fmt(c)}</td><td class="${ok ? 'good' : 'bad'}">${c === null ? '—' : ok ? 'sim' : '+' + fmt(c - opt)}</td><td>${r.alignment ? r.alignment.recs.length : '—'}</td><td>${r.expanded.toLocaleString('pt-BR')}</td><td>${(100 * r.expanded / r.totalStates).toFixed(2)}%</td><td>${r.pushes.toLocaleString('pt-BR')}</td><td>${r.ms.toFixed(1)} ms</td><td class="barcell"><div class="bar" style="width:${(100 * r.expanded / maxE).toFixed(1)}%"></div></td></tr>`;
    });
    html += `</tbody></table><p class="muted small">|V<sub>A</sub>| = ${inst.totalStates(prm.R).toLocaleString('pt-BR')} estados. “Ótimo?” compara com Dijkstra, que é sempre ótimo.</p>`;
    out.innerHTML = html;
  };
  RA.runSweep = function (app) {
    const out = document.getElementById('sw-out');
    const inst = app.instance();
    if (!inst || !inst.P || !inst.n) { out.innerHTML = '<p class="warn-txt">Defina haplótipos e query.</p>'; return; }
    const prm = app.params();
    const rhos = document.getElementById('sw-rho').value.split(/[,;\s]+/).map(Number).filter((x) => !isNaN(x));
    const Rmax = Math.max(0, Math.min(6, +document.getElementById('sw-R').value || 0));
    const ed = Math.min(prm.mis, prm.indel);
    let html = '<table class="cmp-tab sweep"><thead><tr><th>ρ \\ R</th>';
    for (let R = 0; R <= Rmax; R++) html += `<th>R = ${R}</th>`;
    html += '</tr></thead><tbody>';
    rhos.forEach((rho) => {
      const H = RA.computeHeuristic(inst, prm.k, rho, ed);
      html += `<tr><th>ρ = ${fmt(rho)}</th>`;
      for (let R = 0; R <= Rmax; R++) {
        const r = RA.runSearch(inst, H, { R, rho, mis: prm.mis, indel: prm.indel, mode: prm.mode, heuristic: prm.heur, skip: prm.skip, record: false, maxExpand: prm.maxExpand });
        const a = r.alignment;
        if (!a) { html += '<td>—</td>'; continue; }
        const edit = a.nx * prm.mis + (a.ni + a.nd) * prm.indel;
        html += `<td><b>${fmt(a.cost)}</b><div class="small">edição ${fmt(edit)} · ${a.recs.length} rec</div><div class="small muted">${r.expanded.toLocaleString('pt-BR')} exp.</div></td>`;
      }
      html += '</tr>';
    });
    html += '</tbody></table><p class="muted small">Com R maior a qualidade (edição) melhora até atingir o número real de recombinações do read e depois estabiliza; ρ maior reduz o número de recombinações inferidas.</p>';
    out.innerHTML = html;
  };

  /* ---------- log ---------- */
  RA.renderLog = function (app) {
    const box = document.getElementById('log');
    const res = app.result;
    if (!res) { box.innerHTML = '<p class="muted pad">Sem execução.</p>'; return; }
    const t = app.t;
    const from = Math.max(1, t - 40), to = Math.min(res.steps.length, t + 40);
    let html = `<div class="muted small pad">Mostrando passos ${from}–${to} de ${res.steps.length}${res.truncated ? ' (gravação truncada)' : ''}.</div><ol class="loglist" start="${from}">`;
    for (let s = from; s <= to; s++) {
      const st = res.steps[s - 1];
      const types = st.succ.filter((x) => x.status === 'new' || x.status === 'improved').map((x) => x.type).join(' ');
      html += `<li data-step="${s}" class="${s === t ? 'cur' : s > t ? 'future' : ''}">${RA.stateLabel(res.inst, st.key)} <span class="muted">g=${fmt(st.g)} h=${fmt(st.h)} f=${fmt(st.f)}</span> <span class="mvs">${types}</span>${st.target ? ' <b class="good">alvo</b>' : ''}${st.penalty ? ' <span class="warn-txt">penalização</span>' : ''}</li>`;
    }
    html += '</ol>';
    box.innerHTML = html;
    box.querySelectorAll('li[data-step]').forEach((li) => li.addEventListener('click', () => app.setT(+li.dataset.step)));
    const cur = box.querySelector('li.cur');
    if (cur) cur.scrollIntoView({ block: 'center' });
  };

  /* ---------- teoria ---------- */
  RA.renderTheory = function () {
    const box = document.getElementById('theory');
    if (box.dataset.ready) return;
    box.dataset.ready = '1';
    box.innerHTML = `
<div class="th-grid">
<section>
<h3>1. Grafo de variação canônico</h3>
<p><i>G = ⟨V, A, P, λ⟩</i>: vértices <i>V</i>, arcos <i>A ⊆ V×V</i>, haplótipos <i>P</i> (caminhos/walks distintos) e rótulo <i>λ: V → Σ</i> de <b>um caractere por vértice</b>. Neste visualizador os nós podem ter rótulos longos (como no GFA), mas o algoritmo trabalha caractere a caractere: cada letra de um nó é um vértice do grafo canônico.</p>
<p>Um vértice compartilhado por dois haplótipos distintos é um <b>switch node</b> (marcado com ⇄). Um caminho é <i>r-switch</i> se for um mosaico de trechos de haplótipos unidos em <i>r</i> switch nodes ativos.</p>
<h3>2. Problema R-RAAP</h3>
<p>Dado <i>Q</i>, o esquema de custos δ (aqui: match 0, mismatch e indel configuráveis — distância de edição por padrão), a penalidade ρ e o limite <i>R</i>, encontrar o caminho fonte→sorvedouro de custo mínimo:</p>
<div class="eq">custo = custo do alinhamento global de <i>Q</i> com λ(π) &nbsp;+&nbsp; <i>r</i>·ρ, &nbsp;&nbsp; com <i>r</i> ≤ <i>R</i></div>
<h3>3. Recorrência (Eq. 1)</h3>
<div class="eq">M[v,i,p,r] = min {<br>
&nbsp;&nbsp;M[u<sub>v,p</sub>, i, p, r] + δ(λ(v), −) &nbsp;&nbsp;<span class="tag mv-D">D</span> deleção<br>
&nbsp;&nbsp;M[v, i−1, p, r] + δ(−, Q[i]) &nbsp;&nbsp;<span class="tag mv-I">I</span> inserção<br>
&nbsp;&nbsp;M[u<sub>v,p</sub>, i−1, p, r] + δ(λ(v), Q[i]) &nbsp;&nbsp;<span class="tag mv-M">M/X</span><br>
&nbsp;&nbsp;min<sub>p₁ ∈ 𝒫(v)</sub> M[v, i, p₁, r−1] + ρ &nbsp;(se r &gt; 0) &nbsp;&nbsp;<span class="tag mv-R">R</span> recombinação<br>}</div>
<p>As três primeiras são movimentos <i>fixing</i> (seguem o haplótipo <i>p</i>); a última troca de <i>p₁</i> para <i>p</i> no mesmo vértice <i>v</i>. A solução é min<sub>p, r ≤ R</sub> M[t, |Q|, p, r].</p>
<h3>4. Grafo de alinhamento G<sub>A</sub></h3>
<p>Cada entrada <i>(v,i,p,r)</i> é um <b>estado</b>; há uma aresta de µ para ν quando M[µ] aparece na definição de M[ν], com o custo da transição. Arestas de custo 0 ligam a fonte ŝ a <i>(s,0,p,0)</i> e <i>(t,|Q|,p,r)</i> ao alvo t̂. O R-RAAP vira um <b>caminho mínimo ŝ → t̂</b>. Na aba <i>Grafo de alinhamento</i> cada bloco é uma “fatia” (p, r): linhas = caracteres de λ(p), colunas = posições de Q; as ρ-edges ligam blocos de r para r+1.</p>
<p>No modo <b>semiglobal</b> (mapeamento de reads) ŝ liga-se com custo 0 a todo <i>(v,0,p,0)</i> e todo <i>(v,|Q|,p,r)</i> liga-se a t̂.</p>
</section>
<section>
<h3>5. A*</h3>
<ol class="algo">
<li>Coloque os estados iniciais na fronteira <i>F</i> (fila de prioridade) com g = 0.</li>
<li>Extraia de <i>F</i> o estado ν com menor <b>f(ν) = g(ν) + h(ν)</b>; mova-o para o conjunto explorado <i>E</i>.</li>
<li>Se ν é alvo (i = |Q| e, no modo global, último vértice do haplótipo), pare.</li>
<li>Para cada sucessor w: se g(ν) + W(ν,w) &lt; g(w), atualize g(w), o pai de w e insira-o em <i>F</i>.</li>
</ol>
<p>Se <i>h</i> é <b>admissível</b> (nunca superestima o custo real até t̂), o A* devolve a solução ótima. Quanto mais próxima do custo real, menos estados são explorados. <i>G<sub>A</sub></i> é construído sob demanda: só os estados visitados existem.</p>
<h3>6. Seeds e matches</h3>
<p><i>Q</i> é cortada em seeds de tamanho <i>k</i>: o seed <i>i</i> é Q[ik+1 : (i+1)k]. Um <i>(k,p)-match</i> ⟨u,i⟩ é uma ocorrência exata do seed <i>i</i> em λ(p) na posição <i>u</i> (na implementação: um Lt-FM-index por haplótipo).</p>
<h3>7. Heurística de seeds h<sub>s</sub> (Eq. 2) — admissível</h3>
<div class="eq">d<sub>s</sub>(p, S−1) = 0<br>d<sub>s</sub>(p,i) = min { d<sub>s</sub>(p,i+1) se o seed i+1 tem match em p;&nbsp; ed + d<sub>s</sub>(p,i+1);&nbsp; min<sub>p'</sub> d<sub>s</sub>(p',i+1) + ρ }</div>
<p>h<sub>s</sub>(v,j,p,r) = d<sub>s</sub>(p, ⌊j/k⌋). Cada seed futuro ausente em λ(p) custa pelo menos uma edição (ed) ou uma recombinação (ρ). O <b>Teorema 1</b> prova h<sub>s</sub> ≤ custo real (supondo ρ ≥ ed). Ignora a ordem dos seeds e o vértice atual.</p>
<h3>8. Heurística de encadeamento h<sub>c</sub> (Eq. 3)</h3>
<p>Mesma recorrência, mas um seed só é “grátis” se pertence à <b>cadeia mais longa</b> C<sub>k</sub>(p,Q) — sequência de matches com posições e índices crescentes (⟨u₁,i₁⟩ ≺ ⟨u₂,i₂⟩ sse u₁+k−1 &lt; u₂ e i₁ &lt; i₂), calculada por uma variante de LIS. É mais justa (mais poda), mas não há prova de admissibilidade; empiricamente quase sempre é ótima e muito mais rápida.</p>
<h3>9. Otimizações da implementação</h3>
<ul>
<li><b>Salto</b>: ao extrair um estado no início de um seed match encadeado, o A* percorre o match inteiro com custo 0.</li>
<li><b>Penalização</b>: depois de usado, o match sai de C<sub>k</sub>(p,Q) e h(p,l) aumenta ed para l anterior ao seed — outros caminhos que reutilizariam o mesmo match não melhoram a solução.</li>
</ul>
<h3>10. Complexidade</h3>
<p>Pré-processamento O(|Q||P| + Σ<sub>p</sub>|M<sub>k</sub>(p,Q)| log|M<sub>k</sub>(p,Q)| + |P|⌊|Q|/k⌋); exploração no pior caso O(|Q||V||P|R), na prática O(ε<sub>G<sub>A</sub></sub>) — a fração de G<sub>A</sub> explorada, mostrada nas estatísticas.</p>
<h3>Diferenças em relação ao código Rust</h3>
<ul class="small">
<li>No CLI do RecAlign: <code>-k</code> é o número máximo de recombinações (R, padrão 0), <code>-r</code> é ρ (padrão 4), <code>-s</code> é o tamanho do seed (padrão 8), <code>-e</code> escolhe <code>chaining</code>/<code>seeding</code>/<code>fast</code>, <code>-m</code> ativa o modo de mapeamento.</li>
<li>O código usa match 0 e mismatch 1 fixos, e só faz o salto (sem os outros movimentos) quando o estado inicia um match encadeado; aqui o salto é um sucessor <i>extra</i>, preservando os movimentos normais.</li>
<li>A penalização do código soma +1 por match usado; aqui soma ed (igual a 1 com custos unitários).</li>
</ul>
</section>
</div>`;
  };
})(window.RA);
