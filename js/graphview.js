/* RecAlign Visualizer — editor/visualizador SVG do grafo de variação */
window.RA = window.RA || {};
(function (RA) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs = {}, parent) => {
    const e = document.createElementNS(NS, tag);
    for (const k in attrs) if (attrs[k] !== undefined && attrs[k] !== null) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  RA.svgEl = el;

  class GraphView {
    constructor(svg, app) {
      this.svg = svg;
      this.app = app;
      this.view = { x: 60, y: 200, s: 1 };
      this.tool = 'select';
      this.selected = null; // {type:'node', id} | {type:'edge', edge}
      this.showLanes = true;
      this.showIds = true;
      this.showHeat = true;
      this.overlay = null;
      this.nodeCells = new Map();
      this.build();
      this.bind();
    }
    build() {
      const svg = this.svg;
      svg.innerHTML = '';
      const defs = el('defs', {}, svg);
      const mk = el('marker', { id: 'arrow', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
      el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-head' }, mk);
      const mk2 = el('marker', { id: 'arrow-sel', viewBox: '0 0 10 10', refX: 9, refY: 5, markerWidth: 7, markerHeight: 7, orient: 'auto-start-reverse' }, defs);
      el('path', { d: 'M0,0 L10,5 L0,10 z', class: 'arrow-head sel' }, mk2);
      const flt = el('filter', { id: 'soft', x: '-20%', y: '-20%', width: '140%', height: '160%' }, defs);
      el('feDropShadow', { dx: 0, dy: 2, stdDeviation: 2.5, 'flood-opacity': 0.16 }, flt);
      const grid = el('pattern', { id: 'grid', width: 24, height: 24, patternUnits: 'userSpaceOnUse' }, defs);
      el('circle', { cx: 1, cy: 1, r: 1, class: 'grid-dot' }, grid);
      this.bg = el('rect', { class: 'bg', x: -1e5, y: -1e5, width: 2e5, height: 2e5, fill: 'url(#grid)' }, null);
      this.vp = el('g', { class: 'viewport' }, svg);
      this.vp.appendChild(this.bg);
      this.gEdges = el('g', { class: 'edges' }, this.vp);
      this.gLanes = el('g', { class: 'lanes' }, this.vp);
      this.gPath = el('g', { class: 'aln-path' }, this.vp);
      this.gNodes = el('g', { class: 'nodes' }, this.vp);
      this.gTop = el('g', { class: 'top' }, this.vp);
      this.applyView();
    }
    applyView() {
      const v = this.view;
      this.vp.setAttribute('transform', `translate(${v.x},${v.y}) scale(${v.s})`);
    }
    toWorld(cx, cy) {
      const r = this.svg.getBoundingClientRect();
      return { x: (cx - r.left - this.view.x) / this.view.s, y: (cy - r.top - this.view.y) / this.view.s };
    }
    fit() {
      const m = this.app.model;
      if (!m.nodes.size) { this.view = { x: 60, y: 200, s: 1 }; this.applyView(); return; }
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      m.nodes.forEach((n) => {
        x0 = Math.min(x0, n.x); y0 = Math.min(y0, n.y - 20);
        x1 = Math.max(x1, n.x + RA.nodeWidth(n.label)); y1 = Math.max(y1, n.y + RA.NODE_H + 30);
      });
      const r = this.svg.getBoundingClientRect();
      const pad = 40;
      const W = r.width - 56; // espaço dos botões de zoom
      const Hh = r.height - 34; // espaço da legenda
      const s = Math.min(2, Math.max(0.08, Math.min((W - 2 * pad) / (x1 - x0 || 1), (Hh - 2 * pad) / (y1 - y0 || 1))));
      this.view = { s, x: (W - (x1 - x0) * s) / 2 - x0 * s, y: (Hh - (y1 - y0) * s) / 2 - y0 * s };
      this.applyView();
    }
    zoomBy(f, cx, cy) {
      const r = this.svg.getBoundingClientRect();
      if (cx === undefined) { cx = r.left + r.width / 2; cy = r.top + r.height / 2; }
      const px = cx - r.left, py = cy - r.top;
      const s = Math.min(4, Math.max(0.05, this.view.s * f));
      const k = s / this.view.s;
      this.view.x = px - (px - this.view.x) * k;
      this.view.y = py - (py - this.view.y) * k;
      this.view.s = s;
      this.applyView();
    }

    /* ---------- geometria ---------- */
    nodeBox(id) {
      const n = this.app.model.nodes.get(id);
      return n ? { x: n.x, y: n.y, w: RA.nodeWidth(n.label), h: RA.NODE_H } : null;
    }
    charCenter(id, off) {
      const n = this.app.model.nodes.get(id);
      if (!n) return null;
      if (n.label.length > RA.MAX_SHOWN && off >= RA.MAX_SHOWN) return { x: n.x + RA.nodeWidth(n.label) - 18, y: n.y + RA.NODE_H / 2 };
      return { x: n.x + 11 + off * RA.CHAR_W + RA.CHAR_W / 2, y: n.y + RA.NODE_H / 2 };
    }
    // ponto de saída/entrada de um nó dada a orientação
    portOut(id, o, dy = 0) { const b = this.nodeBox(id); return o === '-' ? { x: b.x, y: b.y + b.h / 2 + dy } : { x: b.x + b.w, y: b.y + b.h / 2 + dy }; }
    portIn(id, o, dy = 0) { const b = this.nodeBox(id); return o === '-' ? { x: b.x + b.w, y: b.y + b.h / 2 + dy } : { x: b.x, y: b.y + b.h / 2 + dy }; }
    curve(a, b, ao = '+', bo = '+') {
      const dirA = ao === '-' ? -1 : 1, dirB = bo === '-' ? -1 : 1;
      const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
      const back = (b.x - a.x) * dirA < 10;
      if (back) {
        const lift = 46 + Math.abs(a.y - b.y) * 0.1;
        const yy = Math.max(a.y, b.y) + lift;
        return `M${a.x},${a.y} C${a.x + dirA * 70},${a.y} ${a.x + dirA * 70},${yy} ${(a.x + b.x) / 2},${yy} S${b.x - dirB * 70},${b.y} ${b.x},${b.y}`;
      }
      return `M${a.x},${a.y} C${a.x + dirA * dx},${a.y} ${b.x - dirB * dx},${b.y} ${b.x},${b.y}`;
    }

    /* ---------- renderização ---------- */
    render() {
      const m = this.app.model;
      this.app.tip(null);
      [this.gEdges, this.gLanes, this.gNodes, this.gTop].forEach((g) => { g.innerHTML = ''; });
      this.nodeCells.clear();
      const sw = m.switchNodes();
      // arestas
      m.edges.forEach((e, ei) => {
        if (!m.nodes.has(e.from) || !m.nodes.has(e.to)) return;
        let d;
        if (e.from === e.to) {
          const b = this.nodeBox(e.from);
          d = `M${b.x + b.w},${b.y + 10} C${b.x + b.w + 50},${b.y - 50} ${b.x - 50},${b.y - 50} ${b.x},${b.y + 10}`;
        } else d = this.curve(this.portOut(e.from, e.fo), this.portIn(e.to, e.to_), e.fo, e.to_);
        const sel = this.selected && this.selected.type === 'edge' && this.selected.edge === e;
        el('path', { d, class: 'edge-hit', 'data-edge': ei }, this.gEdges);
        el('path', { d, class: 'edge' + (sel ? ' selected' : ''), 'marker-end': sel ? 'url(#arrow-sel)' : 'url(#arrow)', 'data-edge': ei }, this.gEdges);
      });
      // faixas dos haplótipos
      if (this.showLanes) this.renderLanes();
      // nós
      const hapsByNode = new Map();
      m.haps.forEach((h) => new Set(h.steps.map((s) => s.node)).forEach((id) => {
        if (!hapsByNode.has(id)) hapsByNode.set(id, []);
        hapsByNode.get(id).push(h);
      }));
      m.nodes.forEach((n) => {
        const w = RA.nodeWidth(n.label);
        const g = el('g', { class: 'node' + (sw.has(n.id) ? ' switch' : '') + (this.selected && this.selected.type === 'node' && this.selected.id === n.id ? ' selected' : ''), transform: `translate(${n.x},${n.y})`, 'data-node': n.id }, this.gNodes);
        el('rect', { class: 'node-body', width: w, height: RA.NODE_H, rx: 11, filter: 'url(#soft)' }, g);
        const cells = el('g', { class: 'cells' }, g);
        this.nodeCells.set(n.id, cells);
        const shown = n.label.slice(0, RA.MAX_SHOWN);
        const t = el('text', { class: 'node-seq', x: 11, y: 25 }, g);
        for (let i = 0; i < shown.length; i++) {
          const ts = el('tspan', { x: 11 + i * RA.CHAR_W + RA.CHAR_W / 2, class: 'b-' + shown[i] }, t);
          ts.textContent = shown[i];
        }
        if (n.label.length > RA.MAX_SHOWN) {
          const more = el('text', { class: 'node-more', x: w - 16, y: 25 }, g);
          more.textContent = '…' + n.label.length;
        }
        if (this.showIds) {
          const idt = el('text', { class: 'node-id', x: 4, y: -6 }, g);
          idt.textContent = n.id + (n.label.length > 1 ? ` · ${n.label.length}bp` : '');
        }
        const hs = hapsByNode.get(n.id) || [];
        hs.forEach((h, k) => el('circle', { class: 'hap-dot', cx: 12 + k * 8, cy: RA.NODE_H - 5, r: 2.6, fill: h.color }, g));
        if (sw.has(n.id)) {
          const b = el('text', { class: 'switch-badge', x: w - 5, y: -6, 'text-anchor': 'end' }, g);
          b.textContent = '⇄';
        }
        el('circle', { class: 'port', cx: w, cy: RA.NODE_H / 2, r: 6, 'data-port': n.id }, g);
      });
      this.renderOverlay();
    }
    renderLanes() {
      const m = this.app.model;
      const vis = m.haps.filter((h) => h.visible);
      const P = vis.length;
      vis.forEach((h, idx) => {
        const dy = Math.max(-15, Math.min(15, (idx - (P - 1) / 2) * 5));
        const st = h.steps.filter((s) => m.nodes.has(s.node));
        if (!st.length) return;
        let d = '';
        st.forEach((s, i) => {
          const a = this.portIn(s.node, s.o, dy), b = this.portOut(s.node, s.o, dy);
          if (i === 0) d += `M${a.x - (s.o === '-' ? -14 : 14)},${a.y} L${b.x},${b.y}`;
          else d += ' ' + this.curve(this.portOut(st[i - 1].node, st[i - 1].o, dy), a, st[i - 1].o, s.o).replace(/^M[^C]+/, '') + ` L${b.x},${b.y}`;
          if (i === st.length - 1) d += ` l${s.o === '-' ? -14 : 14},0`;
        });
        el('path', { d, class: 'lane', stroke: h.color, 'data-hap': m.haps.indexOf(h) }, this.gLanes);
      });
    }
    setOverlay(ov) { this.overlay = ov; this.renderOverlay(); }
    renderOverlay() {
      this.nodeCells.forEach((g) => { g.innerHTML = ''; });
      this.gPath.innerHTML = '';
      this.gTop.innerHTML = '';
      this.gNodes.querySelectorAll('.node.active-rec,.node.current').forEach((x) => x.classList.remove('active-rec', 'current'));
      const ov = this.overlay;
      const m = this.app.model;
      if (!ov) return;
      const cellRect = (id, off, cls, fill, op) => {
        const n = m.nodes.get(id);
        const cells = this.nodeCells.get(id);
        if (!n || !cells) return;
        if (off >= RA.MAX_SHOWN) return;
        el('rect', { class: cls, x: 11 + off * RA.CHAR_W, y: 7, width: RA.CHAR_W, height: 26, rx: 3, fill, 'fill-opacity': op }, cells);
      };
      if (this.showHeat && ov.heat) {
        let mx = 1;
        ov.heat.forEach((v) => { mx = Math.max(mx, v); });
        ov.heat.forEach((v, k) => {
          const [id, off] = k.split(':');
          cellRect(id, +off, 'heat', 'var(--heat)', 0.12 + 0.5 * Math.sqrt(v / mx));
        });
      }
      if (ov.path && ov.path.length) {
        // caminho do alinhamento (verde), como na Fig. 1
        let d = '';
        let prev = null;
        ov.path.forEach((c) => {
          const pt = this.charCenter(c.node, c.off);
          if (!pt) return;
          const y = pt.y + 12;
          if (!prev) d += `M${pt.x - 6},${y}`;
          else if (prev.node === c.node) d += ` L${pt.x},${y}`;
          else {
            const a = this.portOut(prev.node, prev.o, 12), b = this.portIn(c.node, c.o, 12);
            d += ` L${a.x},${a.y} ` + this.curve(a, b, prev.o, c.o).replace(/^M[^C]+/, '') + ` L${pt.x},${y}`;
          }
          prev = { node: c.node, o: c.o };
          cellRect(c.node, c.off, 'pathcell', 'var(--path)', 0.32);
        });
        el('path', { d, class: 'aln-line' }, this.gPath);
      }
      if (ov.recNodes) {
        ov.recNodes.forEach((r) => {
          const g = this.gNodes.querySelector(`[data-node="${CSS.escape(r.node)}"]`);
          if (g) g.classList.add('active-rec');
          cellRect(r.node, r.off, 'reccell', 'var(--rec)', 0.85);
        });
      }
      if (ov.current) {
        const c = ov.current;
        const g = this.gNodes.querySelector(`[data-node="${CSS.escape(c.node)}"]`);
        if (g) g.classList.add('current');
        cellRect(c.node, c.off, 'curcell', c.color, 0.9);
        const pt = this.charCenter(c.node, c.off);
        if (pt) {
          el('circle', { class: 'cur-ring', cx: pt.x, cy: pt.y, r: 17, stroke: c.color }, this.gTop);
          const lbl = el('text', { class: 'cur-label', x: pt.x, y: pt.y - 26, 'text-anchor': 'middle' }, this.gTop);
          lbl.textContent = c.text || '';
        }
      }
      if (ov.succ) {
        ov.succ.forEach((c) => cellRect(c.node, c.off, 'succcell', c.color, 0.35));
      }
      // texto branco sobre células fortes
      this.gNodes.querySelectorAll('.node').forEach((g) => {
        const id = g.getAttribute('data-node');
        g.classList.toggle('has-strong', !!(ov.current && ov.current.node === id));
      });
    }

    /* ---------- interação ---------- */
    bind() {
      const svg = this.svg;
      let drag = null;
      svg.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0 && ev.button !== 1) return;
        const t = ev.target;
        const port = t.closest && t.closest('[data-port]');
        const nodeG = t.closest && t.closest('[data-node]');
        const edgeP = t.closest && t.closest('[data-edge]');
        const w = this.toWorld(ev.clientX, ev.clientY);
        svg.setPointerCapture(ev.pointerId);
        if (ev.button === 1) { drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: this.view.x, vy: this.view.y }; return; }
        if (nodeG) {
          const id = nodeG.getAttribute('data-node');
          if (this.tool === 'trace') { this.app.traceAppend(id); drag = null; return; }
          if (port || this.tool === 'connect' || ev.shiftKey) {
            drag = { kind: 'link', from: id, line: el('path', { class: 'edge temp' }, this.gTop) };
            return;
          }
          const n = this.app.model.nodes.get(id);
          this.select({ type: 'node', id });
          drag = { kind: 'node', id, dx: w.x - n.x, dy: w.y - n.y, moved: false };
          return;
        }
        if (edgeP) {
          const e = this.app.model.edges[+edgeP.getAttribute('data-edge')];
          this.select({ type: 'edge', edge: e });
          drag = null;
          return;
        }
        this.select(null);
        drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, vx: this.view.x, vy: this.view.y };
        svg.classList.add('panning');
      });
      svg.addEventListener('pointermove', (ev) => {
        if (!drag) return;
        if (drag.kind === 'pan') {
          this.view.x = drag.vx + ev.clientX - drag.sx;
          this.view.y = drag.vy + ev.clientY - drag.sy;
          this.applyView();
        } else if (drag.kind === 'node') {
          const w = this.toWorld(ev.clientX, ev.clientY);
          const n = this.app.model.nodes.get(drag.id);
          n.x = Math.round((w.x - drag.dx) / 4) * 4;
          n.y = Math.round((w.y - drag.dy) / 4) * 4;
          drag.moved = true;
          if (!drag.raf) drag.raf = requestAnimationFrame(() => { drag && (drag.raf = 0); this.render(); });
        } else if (drag.kind === 'link') {
          const w = this.toWorld(ev.clientX, ev.clientY);
          const a = this.portOut(drag.from, '+');
          drag.line.setAttribute('d', this.curve(a, w));
        }
      });
      const end = (ev) => {
        if (!drag) return;
        svg.classList.remove('panning');
        if (drag.kind === 'link') {
          drag.line.remove();
          const tgt = document.elementFromPoint(ev.clientX, ev.clientY);
          const nodeG = tgt && tgt.closest && tgt.closest('[data-node]');
          if (nodeG) {
            const to = nodeG.getAttribute('data-node');
            if (this.app.model.addEdge(drag.from, to)) { this.app.modelChanged('Aresta ' + drag.from + ' → ' + to + ' criada'); }
          }
        } else if (drag.kind === 'node' && drag.moved) {
          this.app.persist();
        }
        drag = null;
      };
      svg.addEventListener('pointerup', end);
      svg.addEventListener('pointercancel', end);
      svg.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        this.zoomBy(Math.exp(-ev.deltaY * 0.0015), ev.clientX, ev.clientY);
      }, { passive: false });
      svg.addEventListener('dblclick', (ev) => {
        const nodeG = ev.target.closest && ev.target.closest('[data-node]');
        if (nodeG) { this.app.focusNodeEditor(nodeG.getAttribute('data-node')); return; }
        const w = this.toWorld(ev.clientX, ev.clientY);
        const n = this.app.model.addNode('A', Math.round(w.x - 20), Math.round(w.y - 20));
        this.select({ type: 'node', id: n.id });
        this.app.modelChanged('Nó ' + n.id + ' criado');
        this.app.focusNodeEditor(n.id);
      });
      // tooltip simples nos nós
      svg.addEventListener('pointerover', (ev) => {
        const nodeG = ev.target.closest && ev.target.closest('[data-node]');
        const lane = ev.target.closest && ev.target.closest('.lane');
        if (nodeG) {
          const id = nodeG.getAttribute('data-node');
          const n = this.app.model.nodes.get(id);
          const hs = this.app.model.hapsThrough(id).map((h) => h.name);
          this.app.tip(`<b>nó ${id}</b> · ${n.label.length} bp<br><span class="mono">${n.label.length > 60 ? n.label.slice(0, 60) + '…' : n.label}</span><br>haplótipos: ${hs.join(', ') || '—'}${hs.length >= 2 ? '<br><i>switch node</i>' : ''}`, ev);
        } else if (lane) {
          const h = this.app.model.haps[+lane.getAttribute('data-hap')];
          if (h) this.app.tip(`<b style="color:${h.color}">${h.name}</b><br>${h.steps.length} nós · ${this.app.model.hapString(h).length} bp`, ev);
        }
      });
      svg.addEventListener('pointerout', () => this.app.tip(null));
    }
    select(sel) {
      this.selected = sel;
      this.render();
      this.app.onSelect(sel);
    }
  }
  RA.GraphView = GraphView;
})(window.RA);
