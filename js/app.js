/* RecAlign Visualizer — aplicação: estado, interface, reprodução e persistência */
(function (RA) {
  'use strict';
  const $ = (s) => document.querySelector(s);
  const $$ = (s) => [...document.querySelectorAll(s)];
  const esc = RA.esc, fmt = RA.fmt;
  const STORE = 'recalign-viz-v1';

  const app = {
    model: new RA.Model(),
    result: null,
    exact: null,
    t: 0,
    T: 0,
    truth: null,
    activeHap: 0,
    tab: 'step',
    hist: [],
    histIdx: -1,
    playing: false,
  };
  window.RAapp = app;

  /* ---------- parâmetros ---------- */
  app.params = () => ({
    Q: RA.cleanSeq($('#query').value),
    k: Math.max(1, parseInt($('#p-k').value, 10) || 1),
    rho: Math.max(0, parseFloat($('#p-rho').value) || 0),
    R: Math.max(0, Math.min(6, parseInt($('#p-R').value, 10) || 0)),
    mis: Math.max(0, parseFloat($('#p-mis').value) || 0),
    indel: Math.max(0.5, parseFloat($('#p-indel').value) || 1),
    mode: $('#p-mode').value,
    heur: $('#p-heur').value,
    skip: $('#p-skip').checked,
    maxExpand: Math.max(1000, parseInt($('#p-max').value, 10) || 400000),
    recordLimit: Math.max(100, parseInt($('#p-rec').value, 10) || 60000),
  });
  app.setParams = (p) => {
    if (p.Q != null) $('#query').value = p.Q;
    if (p.k != null) $('#p-k').value = p.k;
    if (p.rho != null) $('#p-rho').value = p.rho;
    if (p.R != null) $('#p-R').value = p.R;
    if (p.mis != null) $('#p-mis').value = p.mis;
    if (p.indel != null) $('#p-indel').value = p.indel;
    if (p.mode) $('#p-mode').value = p.mode;
    if (p.heur) $('#p-heur').value = p.heur;
    if (p.skip != null) $('#p-skip').checked = !!p.skip;
    updateQLen();
  };
  app.instance = () => RA.buildInstance(app.model, $('#query').value);

  /* ---------- execução ---------- */
  app.run = function (opts = {}) {
    stop();
    const prm = app.params();
    const inst = app.instance();
    const msg = $('#run-msg');
    if (!inst.P) { app.result = null; msg.innerHTML = '<span class="warn-txt">Defina ao menos um haplótipo com nós.</span>'; renderAll(); return; }
    if (!inst.n) { app.result = null; msg.innerHTML = '<span class="warn-txt">Digite uma query.</span>'; renderAll(); return; }
    const ed = Math.min(prm.mis, prm.indel);
    const H = RA.computeHeuristic(inst, prm.k, prm.rho, ed);
    app.lastH = H;
    const res = RA.runSearch(inst, H, {
      R: prm.R, rho: prm.rho, mis: prm.mis, indel: prm.indel, mode: prm.mode,
      heuristic: prm.heur, skip: prm.skip, maxExpand: prm.maxExpand, recordLimit: prm.recordLimit,
    });
    app.result = res;
    app.exact = null;
    app.matrix.selectedKey = null;
    $('#m-exact').checked = false;
    app.matrix.showExact = false;
    app.T = res.steps.length;
    app.t = opts.atStart ? 0 : app.T;
    $('#pb-slider').max = app.T;
    let m = `<span class="good">✓</span> ${res.expanded.toLocaleString('pt-BR')} estados expandidos em ${res.ms.toFixed(1)} ms`;
    if (!res.alignment) m = `<span class="warn-txt">Nenhum alinhamento ${res.hitLimit ? '— limite de expansões atingido' : ''}</span>`;
    if (res.truncated) m += ` <span class="warn-txt">· gravados só os primeiros ${res.steps.length.toLocaleString('pt-BR')} passos</span>`;
    if (prm.rho < ed && prm.heur !== 'none') m += ' <span class="warn-txt">· ρ &lt; ed</span>';
    msg.innerHTML = m;
    if (opts.fitMatrix !== false) { app.matrix.needsFit = true; requestAnimationFrame(() => app.matrix.draw()); }
    renderAll();
    if (opts.tab) setTab(opts.tab);
  };
  let autoTimer = 0;
  app.autoRun = function () {
    clearTimeout(autoTimer);
    autoTimer = setTimeout(() => {
      const inst = app.instance();
      if (!inst.P || !inst.n) { app.result = null; renderAll(); return; }
      if (inst.totalStates(app.params().R) > 3e6) { $('#run-msg').innerHTML = '<span class="muted">Instância grande: clique em Executar A*.</span>'; app.result = null; renderAll(); return; }
      app.run({ fitMatrix: true });
    }, 280);
  };
  app.currentStep = () => (app.result && app.t > 0 ? app.result.steps[app.t - 1] : null);

  /* ---------- reprodução ---------- */
  app.setT = function (t) {
    if (!app.result) return;
    app.t = Math.max(0, Math.min(app.T, t | 0));
    renderTime();
  };
  let raf = 0, lastTs = 0, acc = 0;
  const speed = () => Math.round(Math.pow(10, (+$('#pb-speed').value / 100) * 3));
  function play() {
    if (!app.result) return;
    if (app.t >= app.T) app.t = 0;
    app.playing = true;
    $('#pb-play').textContent = '❚❚';
    lastTs = performance.now(); acc = 0;
    const loop = (ts) => {
      if (!app.playing) return;
      acc += ((ts - lastTs) / 1000) * speed();
      lastTs = ts;
      if (acc >= 1) {
        const n = Math.floor(acc); acc -= n;
        app.t = Math.min(app.T, app.t + n);
        renderTime();
        if (app.t >= app.T) { stop(); return; }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  }
  function stop() {
    app.playing = false;
    cancelAnimationFrame(raf);
    $('#pb-play').textContent = '▶';
  }

  /* ---------- renderização ---------- */
  function renderAll() {
    renderSidebar();
    app.gv.render();
    renderTime();
    if (app.tab === 'heur') RA.renderHeuristic(app);
    if (app.tab === 'aln') RA.renderAlignment(app);
  }
  function renderTime() {
    const res = app.result;
    $('#pb-slider').value = app.t;
    $('#pb-slider').max = app.T;
    $('#pb-step').textContent = res ? `passo ${app.t.toLocaleString('pt-BR')} / ${app.T.toLocaleString('pt-BR')}` : 'sem execução';
    updateGraphOverlay();
    renderStats();
    if (app.tab === 'matrix') {
      const st = app.currentStep();
      if (st && app.matrix.follow && app.playing) app.matrix.centerOn(st.key);
      app.matrix.draw();
    }
    if (app.tab === 'step') { RA.renderStep(app); RA.renderQueue(app); }
    if (app.tab === 'log') RA.renderLog(app);
    if (app.tab === 'heur' && res && res.opts.skip && res.penalties.length && !app.playing) RA.renderHeuristic(app);
  }
  function updateGraphOverlay() {
    const res = app.result;
    if (!res) { app.gv.setOverlay(null); return; }
    const inst = res.inst;
    const ov = { heat: new Map() };
    const lim = Math.min(app.t, res.closedLog.length);
    for (let s = 0; s < lim; s++) {
      const d = inst.dec(res.closedLog[s]);
      if (d.u < 0) continue;
      const c = inst.haps[d.p].chars[d.u];
      const k = c.node + ':' + c.off;
      ov.heat.set(k, (ov.heat.get(k) || 0) + 1);
    }
    const st = app.currentStep();
    if (st && app.t < app.T) {
      const d = inst.dec(st.key);
      if (d.u >= 0) {
        const c = inst.haps[d.p].chars[d.u];
        ov.current = { node: c.node, off: c.off, color: inst.haps[d.p].color, text: `i=${d.i} · r=${d.r} · f=${fmt(st.f)}` };
      }
      ov.succ = st.succ.filter((s) => s.status === 'new' || s.status === 'improved').map((s) => {
        const e = inst.dec(s.key);
        if (e.u < 0) return null;
        const c = inst.haps[e.p].chars[e.u];
        return { node: c.node, off: c.off, color: inst.haps[e.p].color };
      }).filter(Boolean);
    }
    if (app.t >= app.T && res.alignment) {
      const a = res.alignment;
      ov.path = a.cols.filter((c) => c.op !== 'I').map((c) => { const ch = inst.haps[c.p].chars[c.u]; return { node: ch.node, off: ch.off, o: ch.o }; });
      ov.recNodes = a.recs.map((r) => ({ node: r.node, off: r.off }));
    }
    app.gv.setOverlay(ov);
  }
  function renderStats() {
    const res = app.result;
    const box = $('#stats');
    if (!res) { box.innerHTML = '<span class="muted">Sem execução — configure e clique em Executar A*.</span>'; return; }
    const a = res.alignment;
    const hn = { chain: 'h_c', seed: 'h_s', none: 'h = 0' }[res.opts.heuristic];
    box.innerHTML = `
      <span><b>${a ? fmt(a.cost) : '—'}</b> custo</span>
      <span><b>${a ? a.recs.length : '—'}</b> recomb.</span>
      <span><b>${res.expanded.toLocaleString('pt-BR')}</b> expandidos</span>
      <span><b>${(100 * res.expanded / res.totalStates).toFixed(2)}%</b> de |V<sub>A</sub>| = ${res.totalStates.toLocaleString('pt-BR')}</span>
      <span><b>${res.pushes.toLocaleString('pt-BR')}</b> inserções em F</span>
      <span><b>${res.ms.toFixed(1)}</b> ms</span>
      <span class="muted">${hn}${res.opts.skip ? ' + otimizações' : ''} · k=${res.H.k} · ρ=${fmt(res.opts.rho)} · R=${res.opts.R} · ${res.opts.mode === 'semi' ? 'semiglobal' : 'global'}</span>`;
  }

  /* ---------- barra lateral ---------- */
  function renderSidebar() {
    const m = app.model;
    const sw = m.switchNodes();
    const bp = [...m.nodes.values()].reduce((s, n) => s + n.label.length, 0);
    $('#graph-stats').textContent = `${m.nodes.size} nós · ${m.edges.length} arestas · ${bp} bp · ${sw.size} switch`;
    renderHapList();
    renderInspector();
    renderLegend();
    $('#graph-hint').style.display = m.nodes.size ? 'none' : '';
  }
  function renderHapList() {
    const box = $('#hap-list');
    const m = app.model;
    if (!m.haps.length) { box.innerHTML = '<p class="muted small">Nenhum haplótipo. Clique em “+ Haplótipo” e use a ferramenta Traçar.</p>'; return; }
    box.innerHTML = m.haps.map((h, i) => {
      const s = m.hapString(h);
      return `<div class="hap ${i === app.activeHap ? 'active' : ''}" data-i="${i}">
        <div class="hap-row">
          <input type="color" value="${h.color}" data-act="color" title="Cor">
          <input class="hap-name" value="${esc(h.name)}" data-act="name" spellcheck="false">
          <button class="ico ${h.visible ? '' : 'off'}" data-act="vis" title="Mostrar/ocultar faixa">👁</button>
          <button class="ico" data-act="query" title="Usar λ(p) como query">Q</button>
          <button class="ico" data-act="del" title="Remover haplótipo">✕</button>
        </div>
        <input class="hap-steps mono" value="${esc(m.hapStepsText(h))}" data-act="steps" spellcheck="false" title="Passos: id+orientação, ex. 1+ 2+ 4-">
        <div class="hap-seq mono" title="${esc(s)}">λ(p) = ${esc(s.length > 46 ? s.slice(0, 46) + '…' : s) || 'ε'} <span class="muted">(${s.length} bp)</span></div>
      </div>`;
    }).join('');
  }
  function renderInspector() {
    const box = $('#inspector');
    const sel = app.gv.selected;
    const m = app.model;
    if (!sel) { box.innerHTML = '<p class="muted small">Selecione um nó ou aresta para editar.</p>'; return; }
    if (sel.type === 'node') {
      const n = m.nodes.get(sel.id);
      if (!n) { box.innerHTML = ''; return; }
      const hs = m.hapsThrough(n.id);
      box.innerHTML = `<div class="insp-head">Nó <b>${esc(n.id)}</b> ${hs.length >= 2 ? '<span class="pill warn">switch node</span>' : ''}</div>
        <label class="field"><span>rótulo (sequência)</span><input id="insp-label" class="mono" value="${esc(n.label)}" spellcheck="false"></label>
        <div class="small muted">haplótipos: ${hs.map((h) => `<span style="color:${h.color}">${esc(h.name)}</span>`).join(', ') || '—'}</div>
        <div class="btnrow">
          <button class="btn sm" id="insp-append" title="Acrescenta ao haplótipo ativo">+ ao haplótipo ativo</button>
          <button class="btn sm" id="insp-split" ${n.label.length < 2 ? 'disabled' : ''} title="Divide em nós de 1 caractere (grafo canônico)">Dividir em caracteres</button>
          <button class="btn sm danger" id="insp-del">Excluir</button>
        </div>`;
      const inp = $('#insp-label');
      inp.addEventListener('change', () => {
        const v = RA.cleanSeq(inp.value);
        if (!v) { inp.value = n.label; return; }
        n.label = v;
        app.modelChanged('Rótulo do nó ' + n.id + ' alterado');
      });
      $('#insp-append').addEventListener('click', () => app.traceAppend(n.id));
      $('#insp-split').addEventListener('click', () => splitNode(n.id));
      $('#insp-del').addEventListener('click', () => deleteSelection());
    } else {
      const e = sel.edge;
      box.innerHTML = `<div class="insp-head">Aresta <b>${esc(e.from)}${e.fo} → ${esc(e.to)}${e.to_}</b></div>
        <div class="grid2">
          <label class="field"><span>orientação origem</span><select id="insp-fo"><option ${e.fo === '+' ? 'selected' : ''}>+</option><option ${e.fo === '-' ? 'selected' : ''}>-</option></select></label>
          <label class="field"><span>orientação destino</span><select id="insp-to"><option ${e.to_ === '+' ? 'selected' : ''}>+</option><option ${e.to_ === '-' ? 'selected' : ''}>-</option></select></label>
        </div>
        <div class="btnrow"><button class="btn sm danger" id="insp-del">Excluir aresta</button></div>`;
      $('#insp-fo').addEventListener('change', (ev) => { e.fo = ev.target.value; app.modelChanged(); });
      $('#insp-to').addEventListener('change', (ev) => { e.to_ = ev.target.value; app.modelChanged(); });
      $('#insp-del').addEventListener('click', () => deleteSelection());
    }
  }
  function renderLegend() {
    const m = app.model;
    $('#legend').innerHTML = m.haps.map((h) => `<span><i style="background:${h.color}"></i>${esc(h.name)}</span>`).join('') +
      '<span><i class="lg-path"></i>alinhamento</span><span><i class="lg-rec"></i>recombinação</span><span><b>⇄</b> switch node</span>';
  }

  /* ---------- edição do modelo ---------- */
  app.modelChanged = function (msg) {
    pushHist();
    app.result = null;
    app.exact = null;
    app.T = 0; app.t = 0;
    renderAll();
    if (msg) toast(msg);
    app.autoRun();
  };
  app.persist = function () {
    pushHist();
    save();
  };
  function pushHist() {
    const j = JSON.stringify(app.model.toJSON());
    if (app.hist[app.histIdx] === j) { save(); return; }
    app.hist = app.hist.slice(0, app.histIdx + 1);
    app.hist.push(j);
    if (app.hist.length > 120) app.hist.shift();
    app.histIdx = app.hist.length - 1;
    save();
  }
  function undo(dir) {
    const ni = app.histIdx + dir;
    if (ni < 0 || ni >= app.hist.length) return;
    app.histIdx = ni;
    app.model = new RA.Model().load(JSON.parse(app.hist[ni]));
    app.gv.selected = null;
    app.result = null;
    renderAll();
    app.autoRun();
    save();
    toast(dir < 0 ? 'Desfeito' : 'Refeito');
  }
  app.onSelect = () => renderInspector();
  app.focusNodeEditor = function (id) {
    if (!app.gv.selected || app.gv.selected.id !== id) app.gv.select({ type: 'node', id });
    const inp = $('#insp-label');
    if (inp) { inp.focus(); inp.select(); }
  };
  app.traceAppend = function (id) {
    const m = app.model;
    if (!m.haps.length) m.addHap();
    const h = m.haps[Math.min(app.activeHap, m.haps.length - 1)];
    h.steps.push({ node: id, o: '+' });
    m.ensureHapEdges(h);
    app.modelChanged(`Nó ${id} adicionado a ${h.name}`);
  };
  function deleteSelection() {
    const sel = app.gv.selected;
    if (!sel) return;
    if (sel.type === 'node') app.model.removeNode(sel.id);
    else app.model.removeEdge(sel.edge);
    app.gv.selected = null;
    app.modelChanged(sel.type === 'node' ? 'Nó removido' : 'Aresta removida');
  }
  function splitNode(id) {
    const m = app.model;
    const n = m.nodes.get(id);
    const ids = n.label.split('').map((c, k) => m.addNode(c, n.x + k * 52, n.y).id);
    for (let k = 0; k + 1 < ids.length; k++) m.addEdge(ids[k], ids[k + 1]);
    m.edges.forEach((e) => {
      if (e.from === id) e.from = e.fo === '+' ? ids[ids.length - 1] : ids[0];
      if (e.to === id) e.to = e.to_ === '+' ? ids[0] : ids[ids.length - 1];
    });
    m.haps.forEach((h) => {
      const st = [];
      h.steps.forEach((s) => {
        if (s.node !== id) st.push(s);
        else if (s.o === '+') ids.forEach((x) => st.push({ node: x, o: '+' }));
        else ids.slice().reverse().forEach((x) => st.push({ node: x, o: '-' }));
      });
      h.steps = st;
    });
    m.nodes.delete(id);
    m.layout();
    app.gv.selected = null;
    app.modelChanged('Nó dividido em ' + ids.length + ' vértices');
    app.gv.fit();
  }

  /* ---------- interações de estado (matriz) ---------- */
  app.stateTooltip = function (key) {
    const res = app.result;
    const inst = res.inst;
    const d = inst.dec(key);
    if (d.u >= inst.haps[d.p].chars.length) return null;
    const op = res.openedAt.get(key), cl = res.closedAt.get(key);
    const g = app.matrix.gAt(key, app.t);
    const h = res.hAt.get(key);
    let s = `${RA.stateLabel(inst, key)}<br>`;
    if (op !== undefined && op <= app.t) {
      s += `g = ${fmt(g)} · h = ${fmt(h)} · f = ${fmt(g + h)}<br>aberto no passo ${op}${cl !== undefined ? ` · fechado no passo ${cl}` : ''}`;
      const pt = res.ptype.get(key);
      if (pt) s += `<br>chegou por: ${RA.TYPE[pt][0]}`;
    } else s += '<span class="muted">não visitado até este passo</span>';
    if (app.exact) s += `<br>M exato = ${fmt(app.exact.fwd.get(key))} · h* = ${fmt(app.exact.back.get(key))}`;
    return s;
  };
  app.onStateSelected = function (key) {
    if (key == null || !app.result) return;
    const res = app.result;
    if (!res.parent.has(key)) toast('Estado não visitado pela busca');
  };
  app.selectState = function (key) {
    setTab('matrix');
    app.matrix.selectedKey = key;
    app.matrix.centerOn(key);
    app.matrix.draw();
  };
  app.syncFollow = () => { $('#m-follow').checked = app.matrix.follow; };

  /* ---------- tooltip & toast ---------- */
  const tipEl = $('#tooltip');
  app.tip = function (html, ev) {
    if (!html) { tipEl.style.opacity = 0; return; }
    tipEl.innerHTML = html;
    tipEl.style.opacity = 1;
    const x = ev.clientX + 14, y = ev.clientY + 14;
    const r = tipEl.getBoundingClientRect();
    tipEl.style.left = Math.min(x, window.innerWidth - r.width - 8) + 'px';
    tipEl.style.top = Math.min(y, window.innerHeight - r.height - 8) + 'px';
  };
  let toastT = 0;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastT);
    toastT = setTimeout(() => t.classList.remove('show'), 1800);
  }
  app.toast = toast;

  /* ---------- abas ---------- */
  function setTab(tab) {
    app.tab = tab;
    $$('#tabs button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    $$('.tab').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    if (tab === 'heur') RA.renderHeuristic(app);
    if (tab === 'aln') RA.renderAlignment(app);
    if (tab === 'cmp') RA.renderCompare(app);
    if (tab === 'theory') RA.renderTheory(app);
    if (tab === 'matrix') requestAnimationFrame(() => app.matrix.draw());
    renderTime();
    try { localStorage.setItem(STORE + '-tab', tab); } catch (e) { /* ignora */ }
  }

  /* ---------- persistência ---------- */
  function save() {
    try {
      localStorage.setItem(STORE, JSON.stringify({ model: app.model.toJSON(), params: app.params(), activeHap: app.activeHap }));
    } catch (e) { /* armazenamento indisponível */ }
  }
  function loadPreset(id) {
    const p = RA.PRESETS.find((x) => x.id === id) || RA.PRESETS[0];
    app.model = p.build();
    const prm = Object.assign({}, p.params);
    if (p.queryFn) prm.Q = p.queryFn();
    app.setParams(prm);
    app.truth = p.truthFn ? p.truthFn() : null;
    app.activeHap = 0;
    app.gv.selected = null;
    app.hist = []; app.histIdx = -1;
    pushHist();
    $('#preset').value = p.id;
    renderAll();
    app.gv.fit();
    $('#run-msg').innerHTML = `<div class="note">${p.note}</div>`;
    app.run({ fitMatrix: true });
    $('#run-msg').insertAdjacentHTML('beforeend', `<div class="note">${p.note}</div>`);
    if (prm.tab) setTab(prm.tab);
  }

  /* ---------- export / import ---------- */
  function download(name, text, type = 'text/plain') {
    const blob = text instanceof Blob ? text : new Blob([text], { type });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportSVG() {
    const svg = $('#graph').cloneNode(true);
    const cs = getComputedStyle(document.documentElement);
    const v = (n) => cs.getPropertyValue(n).trim();
    const style = `
      .bg{fill:${v('--canvas')}} .grid-dot{fill:${v('--grid')}}
      .edge{fill:none;stroke:${v('--edge')};stroke-width:1.4} .edge-hit{display:none} .arrow-head{fill:${v('--edge')}}
      .lane{fill:none;stroke-width:3.5;stroke-opacity:.7;stroke-linecap:round;stroke-linejoin:round}
      .node-body{fill:${v('--node')};stroke:${v('--node-stroke')};stroke-width:1.3}
      .node.switch .node-body{stroke:${v('--switch')};stroke-width:1.8}
      .node.active-rec .node-body{fill:${v('--rec-soft')};stroke:${v('--rec')};stroke-width:2.5}
      .node-seq{font:600 15px 'JetBrains Mono',monospace;fill:${v('--text')};text-anchor:middle}
      .node-id,.switch-badge{font:600 11px Inter,sans-serif;fill:${v('--muted')}} .node-more{font:11px Inter;fill:${v('--muted')};text-anchor:middle}
      .port,.cur-ring,.cur-label{display:none} .aln-line{fill:none;stroke:${v('--path')};stroke-width:7;stroke-opacity:.55;stroke-linecap:round;stroke-linejoin:round}`;
    const st = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    st.textContent = style;
    svg.insertBefore(st, svg.firstChild);
    const bb = $('#graph').querySelector('.viewport').getBBox();
    const m = app.model;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    m.nodes.forEach((n) => { x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y); x1 = Math.max(x1, n.x + RA.nodeWidth(n.label)); y1 = Math.max(y1, n.y + RA.NODE_H); });
    if (!isFinite(x0)) { x0 = bb.x; y0 = bb.y; x1 = bb.x + bb.width; y1 = bb.y + bb.height; }
    x0 -= 60; y0 -= 70; x1 += 60; y1 += 80;
    svg.querySelector('.viewport').setAttribute('transform', '');
    svg.setAttribute('viewBox', `${x0} ${y0} ${x1 - x0} ${y1 - y0}`);
    svg.setAttribute('width', x1 - x0); svg.setAttribute('height', y1 - y0);
    svg.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    download('recalign-grafo.svg', new XMLSerializer().serializeToString(svg), 'image/svg+xml');
  }
  function doExport(kind) {
    const m = app.model;
    if (kind === 'gfa') download('grafo.gfa', m.toGFA());
    if (kind === 'json') download('recalign-projeto.json', JSON.stringify({ format: 'recalign-visualizer/1', model: m.toJSON(), params: app.params() }, null, 1), 'application/json');
    if (kind === 'gaf') {
      if (!app.result || !app.result.alignment) { toast('Execute o alinhamento primeiro'); return; }
      download('alinhamento.gaf', RA.gafLine(app.result.inst, m, app.result.alignment, 'query') + '\n');
    }
    if (kind === 'svg') exportSVG();
    if (kind === 'png') {
      setTab('matrix');
      requestAnimationFrame(() => { $('#matrix').toBlob((b) => download('grafo-de-alinhamento.png', b)); });
    }
    if (kind === 'link') {
      const data = JSON.stringify({ model: m.toJSON(), params: app.params() });
      const b64 = btoa(unescape(encodeURIComponent(data)));
      const url = location.href.split('#')[0] + '#m=' + b64;
      history.replaceState(null, '', '#m=' + b64);
      (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(() => toast('Link copiado'), () => toast('Link colocado na barra de endereço'));
    }
  }
  function importText(name, text) {
    try {
      const tt = text.trim();
      if (tt[0] === '{') {
        const j = JSON.parse(tt);
        const mj = j.model || j;
        app.model = new RA.Model().load(mj);
        if (!mj.nodes.some((n) => n.x || n.y)) app.model.layout();
        if (j.params) app.setParams(j.params);
      } else if (/^[SHLPW]\t/m.test(tt)) {
        app.model = RA.Model.fromGFA(tt);
      } else if (/^>/m.test(tt)) {
        $('#msa-text').value = tt;
        $('#dlg-msa').showModal();
        return;
      } else throw new Error('Formato não reconhecido');
      app.activeHap = 0;
      app.gv.selected = null;
      app.modelChanged(`Importado: ${name}`);
      app.gv.fit();
    } catch (e) {
      toast('Erro ao importar: ' + e.message);
    }
  }

  /* ---------- inicialização ---------- */
  function updateQLen() { $('#q-len').textContent = `(${RA.cleanSeq($('#query').value).length} bp)`; }

  function bindUI() {
    // presets
    $('#preset').innerHTML = RA.PRESETS.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('') + '<option value="custom" hidden>— modelo próprio —</option>';
    $('#preset').addEventListener('change', (e) => loadPreset(e.target.value));
    $('#btn-new').addEventListener('click', () => { if (confirm('Começar um grafo vazio? (o atual pode ser exportado antes)')) loadPreset('empty'); });
    // ferramentas
    $$('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
    $('#btn-add-node').addEventListener('click', () => {
      const r = $('#graph').getBoundingClientRect();
      const w = app.gv.toWorld(r.left + r.width / 2, r.top + r.height / 2);
      const n = app.model.addNode('A', Math.round(w.x), Math.round(w.y));
      app.gv.selected = { type: 'node', id: n.id };
      app.modelChanged('Nó ' + n.id + ' criado');
      app.focusNodeEditor(n.id);
    });
    $('#btn-layout').addEventListener('click', () => { app.model.layout(); app.persist(); app.gv.render(); app.gv.fit(); });
    $('#btn-fit').addEventListener('click', () => app.gv.fit());
    $('#z-fit').addEventListener('click', () => app.gv.fit());
    $('#z-in').addEventListener('click', () => app.gv.zoomBy(1.25));
    $('#z-out').addEventListener('click', () => app.gv.zoomBy(0.8));
    $('#btn-undo').addEventListener('click', () => undo(-1));
    $('#btn-redo').addEventListener('click', () => undo(1));
    $('#chk-lanes').addEventListener('change', (e) => { app.gv.showLanes = e.target.checked; app.gv.render(); });
    $('#chk-ids').addEventListener('change', (e) => { app.gv.showIds = e.target.checked; app.gv.render(); });
    $('#chk-heat').addEventListener('change', (e) => { app.gv.showHeat = e.target.checked; app.gv.renderOverlay(); });
    // haplótipos
    $('#btn-add-hap').addEventListener('click', () => {
      app.model.addHap();
      app.activeHap = app.model.haps.length - 1;
      setTool('trace');
      app.modelChanged('Haplótipo criado — clique nos nós em ordem (ferramenta Traçar)');
    });
    const hl = $('#hap-list');
    hl.addEventListener('click', (ev) => {
      const box = ev.target.closest('.hap');
      if (!box) return;
      const i = +box.dataset.i;
      const h = app.model.haps[i];
      const act = ev.target.dataset.act;
      if (act === 'vis') { h.visible = !h.visible; app.persist(); renderHapList(); app.gv.render(); return; }
      if (act === 'del') { if (confirm(`Remover ${h.name}?`)) { app.model.haps.splice(i, 1); app.activeHap = 0; app.modelChanged('Haplótipo removido'); } return; }
      if (act === 'query') { $('#query').value = app.model.hapString(h); updateQLen(); save(); app.autoRun(); toast('Query = λ(' + h.name + ')'); return; }
      if (app.activeHap !== i) { app.activeHap = i; renderHapList(); }
    });
    hl.addEventListener('change', (ev) => {
      const box = ev.target.closest('.hap');
      if (!box) return;
      const h = app.model.haps[+box.dataset.i];
      const act = ev.target.dataset.act;
      if (act === 'color') { h.color = ev.target.value; app.modelChanged(); }
      if (act === 'name') { h.name = ev.target.value.trim() || h.name; app.modelChanged(); }
      if (act === 'steps') {
        const steps = app.model.parseStepsText(ev.target.value);
        const bad = steps.filter((s) => !app.model.nodes.has(s.node));
        if (bad.length) { toast('Nós inexistentes: ' + bad.map((b) => b.node).join(', ')); ev.target.value = app.model.hapStepsText(h); return; }
        h.steps = steps;
        app.model.ensureHapEdges(h);
        app.modelChanged('Passos de ' + h.name + ' atualizados');
      }
    });
    // parâmetros
    $('#query').addEventListener('input', () => { updateQLen(); save(); app.autoRun(); });
    ['#p-k', '#p-rho', '#p-R', '#p-mis', '#p-indel', '#p-mode', '#p-heur', '#p-skip', '#p-max', '#p-rec'].forEach((s) => $(s).addEventListener('change', () => { save(); app.autoRun(); }));
    $('#btn-run').addEventListener('click', () => app.run({ atStart: true, tab: app.tab === 'theory' || app.tab === 'cmp' ? 'matrix' : null }));
    $('#btn-exact').addEventListener('click', () => {
      if (!app.result) app.run();
      if (!app.result) return;
      const inst = app.result.inst;
      if (app.result.totalStates > 4e6) { toast('Instância grande demais para a matriz exata'); return; }
      const o = app.result.opts;
      const t0 = performance.now();
      app.exact = { fwd: RA.exactCosts(inst, o, false), back: RA.exactCosts(inst, o, true) };
      $('#m-exact').checked = true;
      app.matrix.showExact = true;
      $('#m-value').value = 'M';
      app.matrix.valueMode = 'M';
      setTab('matrix');
      toast(`Matriz exata calculada (${(performance.now() - t0).toFixed(0)} ms, ${app.exact.fwd.size.toLocaleString('pt-BR')} estados)`);
    });
    // reprodução
    $('#pb-play').addEventListener('click', () => (app.playing ? stop() : play()));
    $('#pb-first').addEventListener('click', () => { stop(); app.setT(0); });
    $('#pb-last').addEventListener('click', () => { stop(); app.setT(app.T); });
    $('#pb-prev').addEventListener('click', () => { stop(); app.setT(app.t - 1); });
    $('#pb-next').addEventListener('click', () => { stop(); app.setT(app.t + 1); });
    $('#pb-slider').addEventListener('input', (e) => { stop(); app.setT(+e.target.value); });
    const sp = () => { $('#pb-speed-v').textContent = speed() + '/s'; };
    $('#pb-speed').addEventListener('input', sp); sp();
    // abas
    $$('#tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
    // matriz
    $('#m-value').addEventListener('change', (e) => {
      app.matrix.valueMode = e.target.value;
      if ((e.target.value === 'M' || e.target.value === 'hstar') && !app.exact) $('#btn-exact').click();
      app.matrix.draw();
    });
    $('#m-exact').addEventListener('change', (e) => {
      app.matrix.showExact = e.target.checked;
      if (e.target.checked && !app.exact) { $('#btn-exact').click(); return; }
      app.matrix.draw();
    });
    $('#m-follow').addEventListener('change', (e) => { app.matrix.follow = e.target.checked; });
    $('#m-fit').addEventListener('click', () => app.matrix.fit());
    // export/import
    $('#btn-export').addEventListener('click', (e) => { e.stopPropagation(); $('#export-menu').classList.toggle('open'); });
    document.addEventListener('click', () => $('#export-menu').classList.remove('open'));
    $$('#export-menu button').forEach((b) => b.addEventListener('click', () => doExport(b.dataset.export)));
    $('#btn-import').addEventListener('click', () => $('#file-input').click());
    $('#file-input').addEventListener('change', (e) => {
      const f = e.target.files[0];
      if (!f) return;
      f.text().then((t) => importText(f.name, t));
      e.target.value = '';
    });
    // arrastar arquivo
    document.addEventListener('dragover', (e) => e.preventDefault());
    document.addEventListener('drop', (e) => {
      e.preventDefault();
      const f = e.dataTransfer.files[0];
      if (f) f.text().then((t) => importText(f.name, t));
    });
    // MSA
    $('#btn-msa').addEventListener('click', () => {
      if (!$('#msa-text').value) $('#msa-text').value = '>h1\nACGTTGCAAGTCCGATAGGC\n>h2\nACGTAGCAAGTCCGTTAGGC\n>h3\nACGTTGCAGGTCC--TAGGC';
      $('#dlg-msa').showModal();
    });
    $('#msa-ok').addEventListener('click', (e) => {
      try {
        app.model = RA.Model.fromMSA($('#msa-text').value, $('#msa-compact').checked);
        app.activeHap = 0; app.gv.selected = null;
        $('#preset').value = 'custom';
        app.modelChanged('Grafo construído a partir do MSA');
        app.gv.fit();
      } catch (err) { e.preventDefault(); toast(err.message); }
    });
    // simulador
    let simRes = null;
    const simGen = () => {
      try {
        const len = +$('#sim-len').value || 0;
        simRes = RA.simulateRead(app.model, { recs: +$('#sim-recs').value, err: (+$('#sim-err').value || 0) / 100, seed: +$('#sim-seed').value, startHap: +$('#sim-start').value, substring: len > 0, subLen: len });
        $('#sim-out').innerHTML = `<div class="mono wrap">${esc(simRes.query)}</div>
          <div class="small">${simRes.query.length} bp · mosaico: ${simRes.segs.map((s) => esc(s.hap)).join(' → ')} · ${simRes.truth.length} recombinação(ões) · ${simRes.nerr} erro(s)</div>`;
      } catch (err) { $('#sim-out').innerHTML = `<span class="warn-txt">${esc(err.message)}</span>`; }
    };
    $('#btn-sim').addEventListener('click', () => {
      $('#sim-start').innerHTML = '<option value="-1">aleatório</option>' + app.model.haps.map((h, i) => `<option value="${i}">${esc(h.name)}</option>`).join('');
      $('#dlg-sim').showModal();
      simGen();
    });
    $('#sim-gen').addEventListener('click', () => { $('#sim-seed').value = (+$('#sim-seed').value || 0) + 1; simGen(); });
    ['#sim-recs', '#sim-err', '#sim-seed', '#sim-start', '#sim-len'].forEach((s) => $(s).addEventListener('change', simGen));
    $('#sim-use').addEventListener('click', () => {
      if (!simRes) return;
      app.truth = simRes;
      app.setParams({ Q: simRes.query, R: Math.max(app.params().R, simRes.truth.length), mode: (+$('#sim-len').value || 0) > 0 ? 'semi' : app.params().mode });
      save();
      app.run({ tab: 'aln' });
    });
    // ajuda e tema
    $('#btn-help').addEventListener('click', () => $('#dlg-help').showModal());
    $('#btn-theme').addEventListener('click', () => {
      const root = document.documentElement;
      const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
      root.dataset.theme = dark ? 'light' : 'dark';
      try { localStorage.setItem(STORE + '-theme', root.dataset.theme); } catch (e) { /* ignora */ }
      app.gv.render();
      app.matrix.draw();
    });
    // splitter
    const sp2 = $('#splitter');
    sp2.addEventListener('pointerdown', (e) => {
      sp2.setPointerCapture(e.pointerId);
      const work = $('.work').getBoundingClientRect();
      const move = (ev) => {
        const h = Math.max(160, Math.min(work.height - 220, ev.clientY - work.top));
        document.documentElement.style.setProperty('--graph-h', h + 'px');
      };
      const up = () => { sp2.removeEventListener('pointermove', move); sp2.removeEventListener('pointerup', up); app.matrix.draw(); };
      sp2.addEventListener('pointermove', move);
      sp2.addEventListener('pointerup', up);
    });
    window.addEventListener('resize', () => app.matrix.draw());
    // teclado
    document.addEventListener('keydown', (e) => {
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (/INPUT|TEXTAREA|SELECT/.test(tag) || document.querySelector('dialog[open]')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(e.shiftKey ? 1 : -1); return; }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); undo(1); return; }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === ' ') { e.preventDefault(); app.playing ? stop() : play(); }
      else if (e.key === 'ArrowRight') { e.preventDefault(); stop(); app.setT(app.t + (e.shiftKey ? 10 : 1)); }
      else if (e.key === 'ArrowLeft') { e.preventDefault(); stop(); app.setT(app.t - (e.shiftKey ? 10 : 1)); }
      else if (e.key === 'Home') { stop(); app.setT(0); }
      else if (e.key === 'End') { stop(); app.setT(app.T); }
      else if (e.key === 'Delete' || e.key === 'Backspace') { if (app.gv.selected) { e.preventDefault(); deleteSelection(); } }
      else if (e.key === 'f' || e.key === 'F') app.gv.fit();
      else if (e.key === 'v' || e.key === 'V') setTool('select');
      else if (e.key === 'c' || e.key === 'C') setTool('connect');
      else if (e.key === 't' || e.key === 'T') setTool('trace');
      else if (e.key === 'Escape') { setTool('select'); app.gv.select(null); }
    });
  }
  function setTool(tool) {
    app.gv.tool = tool;
    $$('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
    $('#graph').dataset.tool = tool;
    if (tool === 'trace') {
      const h = app.model.haps[app.activeHap];
      toast(h ? `Traçando ${h.name}: clique nos nós em ordem` : 'Crie um haplótipo primeiro');
    }
  }

  function init() {
    try {
      const th = localStorage.getItem(STORE + '-theme');
      if (th) document.documentElement.dataset.theme = th;
    } catch (e) { /* ignora */ }
    app.gv = new RA.GraphView($('#graph'), app);
    app.matrix = new RA.MatrixView($('#matrix'), app);
    bindUI();
    let loaded = false;
    // parâmetros de URL: ?preset=fig2&tab=heur&heur=seed&R=1&rho=2&k=3&skip=1&t=40&mval=h&capture=1&adm=1&theme=light
    const qs = new URLSearchParams(location.search);
    if (qs.get('theme')) document.documentElement.dataset.theme = qs.get('theme');
    if (qs.get('capture')) document.body.classList.add('capture');
    if (qs.get('capture') === 'graph') document.body.classList.add('cap-graph');
    if (qs.get('preset')) {
      loadPreset(qs.get('preset'));
      const over = {};
      ['heur', 'mode', 'Q'].forEach((k) => { if (qs.get(k)) over[k] = qs.get(k); });
      ['R', 'rho', 'k', 'mis', 'indel'].forEach((k) => { if (qs.get(k) != null) over[k] = +qs.get(k); });
      if (qs.get('skip') != null) over.skip = qs.get('skip') === '1';
      app.setParams(over);
      app.run({ fitMatrix: true });
      if (qs.get('t') != null) app.setT(+qs.get('t'));
      if (qs.get('mval')) { $('#m-value').value = qs.get('mval'); app.matrix.valueMode = qs.get('mval'); }
      if (qs.get('exact')) $('#btn-exact').click();
      setTab(qs.get('tab') || 'step');
      if (qs.get('heat') === '0') { app.gv.showHeat = false; $('#chk-heat').checked = false; app.gv.renderOverlay(); }
      if (qs.get('gh')) document.documentElement.style.setProperty('--graph-h', qs.get('gh') + 'px');
      if (qs.get('adm')) { const b = document.getElementById('btn-adm'); if (b) b.click(); }
      requestAnimationFrame(() => { app.gv.fit(); app.matrix.needsFit = true; app.matrix.draw(); });
      return;
    }
    // link compartilhado
    if (location.hash.startsWith('#m=')) {
      try {
        const j = JSON.parse(decodeURIComponent(escape(atob(location.hash.slice(3)))));
        app.model = new RA.Model().load(j.model);
        app.setParams(j.params || {});
        $('#preset').value = 'custom';
        loaded = true;
      } catch (e) { toast('Link inválido'); }
    }
    if (!loaded) {
      try {
        const s = JSON.parse(localStorage.getItem(STORE) || 'null');
        if (s && s.model && s.model.nodes && s.model.nodes.length) {
          app.model = new RA.Model().load(s.model);
          app.setParams(s.params || {});
          app.activeHap = s.activeHap || 0;
          $('#preset').value = 'custom';
          loaded = true;
        }
      } catch (e) { /* ignora */ }
    }
    let tab = 'step';
    try { tab = localStorage.getItem(STORE + '-tab') || 'step'; } catch (e) { /* ignora */ }
    if (!loaded) { loadPreset('fig1'); setTab(tab); return; }
    pushHist();
    renderAll();
    requestAnimationFrame(() => { app.gv.fit(); app.run(); setTab(tab); });
  }
  document.addEventListener('DOMContentLoaded', init);
})(window.RA);
