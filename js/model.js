/* RecAlign Visualizer — modelo do grafo de variação, IO (GFA/JSON/MSA), layout e simulador */
window.RA = window.RA || {};
(function (RA) {
  'use strict';

  const HAP_COLORS = ['#2563eb', '#ea580c', '#0d9488', '#9333ea', '#db2777', '#0891b2', '#ca8a04', '#4f46e5', '#dc2626', '#65a30d', '#7c3aed', '#be185d'];
  RA.HAP_COLORS = HAP_COLORS;

  const COMP = { A: 'T', C: 'G', G: 'C', T: 'A', N: 'N', U: 'A' };
  RA.revcomp = (s) => s.split('').reverse().map((c) => COMP[c] || c).join('');
  RA.cleanSeq = (s) => (s || '').toUpperCase().replace(/[^A-Z]/g, '');

  /* ---------- RNG determinístico ---------- */
  RA.rng = function (seed) {
    let a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };

  /* ---------- Modelo ---------- */
  class Model {
    constructor() {
      this.nodes = new Map(); // id -> {id,label,x,y}
      this.edges = []; // {from,fo,to,to_}
      this.haps = []; // {name,color,steps:[{node,o}],visible}
      this.nextId = 1;
    }
    clone() { const m = new Model(); m.load(this.toJSON()); return m; }

    newId() {
      while (this.nodes.has(String(this.nextId))) this.nextId++;
      return String(this.nextId++);
    }
    addNode(label, x = 0, y = 0, id) {
      id = id != null ? String(id) : this.newId();
      const n = { id, label: RA.cleanSeq(label) || 'A', x, y };
      this.nodes.set(id, n);
      const num = parseInt(id, 10);
      if (!isNaN(num) && num >= this.nextId) this.nextId = num + 1;
      return n;
    }
    removeNode(id) {
      this.nodes.delete(id);
      this.edges = this.edges.filter((e) => e.from !== id && e.to !== id);
      this.haps.forEach((h) => { h.steps = h.steps.filter((s) => s.node !== id); });
    }
    hasEdge(a, b, ao = '+', bo = '+') {
      return this.edges.some((e) => e.from === a && e.to === b && e.fo === ao && e.to_ === bo);
    }
    addEdge(a, b, ao = '+', bo = '+') {
      if (!this.nodes.has(a) || !this.nodes.has(b)) return null;
      if (this.hasEdge(a, b, ao, bo)) return null;
      const e = { from: a, fo: ao, to: b, to_: bo };
      this.edges.push(e);
      return e;
    }
    removeEdge(e) { this.edges = this.edges.filter((x) => x !== e); }
    addHap(name, steps = [], color) {
      const h = {
        name: name || 'hap' + (this.haps.length + 1),
        color: color || HAP_COLORS[this.haps.length % HAP_COLORS.length],
        steps: steps.map((s) => (typeof s === 'string' ? { node: s, o: '+' } : { node: String(s.node), o: s.o || '+' })),
        visible: true,
      };
      this.haps.push(h);
      this.ensureHapEdges(h);
      return h;
    }
    ensureHapEdges(h) {
      for (let i = 0; i + 1 < h.steps.length; i++) {
        const a = h.steps[i], b = h.steps[i + 1];
        if (!this.nodes.has(a.node) || !this.nodes.has(b.node)) continue;
        // aresta equivalente em orientação reversa também vale
        const rev = this.hasEdge(b.node, a.node, a.o === '+' ? '-' : '+', b.o === '+' ? '-' : '+');
        if (!rev) this.addEdge(a.node, b.node, a.o, b.o);
      }
    }
    nodeSeq(id, o = '+') {
      const n = this.nodes.get(id);
      if (!n) return '';
      return o === '-' ? RA.revcomp(n.label) : n.label;
    }
    /* caracteres desenrolados do haplótipo: cada um é um vértice do grafo canônico */
    hapChars(h) {
      const out = [];
      h.steps.forEach((s, si) => {
        const n = this.nodes.get(s.node);
        if (!n) return;
        const L = n.label.length;
        const seq = this.nodeSeq(s.node, s.o);
        for (let k = 0; k < L; k++) {
          out.push({ node: s.node, o: s.o, pos: k, off: s.o === '-' ? L - 1 - k : k, ch: seq[k], step: si });
        }
      });
      return out;
    }
    hapString(h) { return this.hapChars(h).map((c) => c.ch).join(''); }
    hapStepsText(h) { return h.steps.map((s) => s.node + s.o).join(' '); }
    parseStepsText(t) {
      return t.split(/[\s,;]+/).filter(Boolean).map((tok) => {
        let o = '+', id = tok;
        if (/^[<>]/.test(tok)) { o = tok[0] === '<' ? '-' : '+'; id = tok.slice(1); }
        else if (/[+-]$/.test(tok)) { o = tok.slice(-1); id = tok.slice(0, -1); }
        return { node: id, o };
      });
    }
    /* nós compartilhados por >= 2 haplótipos (switch nodes) */
    switchNodes() {
      const cnt = new Map();
      this.haps.forEach((h) => {
        new Set(h.steps.map((s) => s.node)).forEach((id) => cnt.set(id, (cnt.get(id) || 0) + 1));
      });
      const s = new Set();
      cnt.forEach((c, id) => { if (c >= 2) s.add(id); });
      return s;
    }
    hapsThrough(id) { return this.haps.filter((h) => h.steps.some((s) => s.node === id)); }

    toJSON() {
      return {
        format: 'recalign-visualizer/1',
        nodes: [...this.nodes.values()].map((n) => ({ id: n.id, label: n.label, x: Math.round(n.x), y: Math.round(n.y) })),
        edges: this.edges.map((e) => ({ from: e.from, fo: e.fo, to: e.to, to_: e.to_ })),
        haps: this.haps.map((h) => ({ name: h.name, color: h.color, steps: h.steps, visible: h.visible })),
      };
    }
    load(j) {
      this.nodes.clear(); this.edges = []; this.haps = []; this.nextId = 1;
      (j.nodes || []).forEach((n) => this.addNode(n.label, n.x || 0, n.y || 0, n.id));
      (j.edges || []).forEach((e) => this.addEdge(String(e.from), String(e.to), e.fo || '+', e.to_ || '+'));
      (j.haps || []).forEach((h) => { const x = this.addHap(h.name, h.steps, h.color); x.visible = h.visible !== false; });
      return this;
    }

    /* ---------- GFA ---------- */
    toGFA() {
      const lines = ['H\tVN:Z:1.0'];
      this.nodes.forEach((n) => lines.push(`S\t${n.id}\t${n.label}`));
      this.edges.forEach((e) => lines.push(`L\t${e.from}\t${e.fo}\t${e.to}\t${e.to_}\t0M`));
      this.haps.forEach((h) => lines.push(`P\t${h.name}\t${h.steps.map((s) => s.node + s.o).join(',')}\t*`));
      return lines.join('\n') + '\n';
    }
    static fromGFA(text) {
      const m = new Model();
      const S = [], L = [], P = [];
      text.split(/\r?\n/).forEach((line) => {
        const f = line.split('\t');
        if (f[0] === 'S') S.push(f);
        else if (f[0] === 'L') L.push(f);
        else if (f[0] === 'P' || f[0] === 'W') P.push(f);
      });
      S.forEach((f) => m.addNode(f[2] === '*' ? 'N' : f[2], 0, 0, f[1]));
      L.forEach((f) => m.addEdge(f[1], f[3], f[2], f[4]));
      P.forEach((f) => {
        if (f[0] === 'P') {
          const steps = f[2].split(',').filter(Boolean).map((t) => ({ node: t.slice(0, -1), o: t.slice(-1) }));
          m.addHap(f[1], steps);
        } else {
          // W sample hapIdx seqId start end walk
          const walk = f[6] || '';
          const steps = [];
          const re = /([<>])([^<>]+)/g; let mt;
          while ((mt = re.exec(walk))) steps.push({ node: mt[2], o: mt[1] === '<' ? '-' : '+' });
          m.addHap(`${f[1]}#${f[2]}#${f[3]}`, steps);
        }
      });
      m.layout();
      return m;
    }

    /* ---------- MSA -> grafo de variação canônico ---------- */
    static fromMSA(text, compact = true) {
      const recs = parseFasta(text);
      if (!recs.length) throw new Error('Nenhuma sequência encontrada.');
      const W = Math.max(...recs.map((r) => r.seq.length));
      const m = new Model();
      const steps = recs.map(() => []);
      for (let c = 0; c < W; c++) {
        const colNodes = {};
        recs.forEach((r, ri) => {
          const ch = (r.seq[c] || '-').toUpperCase();
          if (ch === '-' || ch === '.') return;
          if (!colNodes[ch]) colNodes[ch] = m.addNode(ch).id;
          steps[ri].push({ node: colNodes[ch], o: '+' });
        });
      }
      recs.forEach((r, ri) => m.addHap(r.name, steps[ri]));
      if (compact) m.compact();
      m.renumber();
      m.layout();
      return m;
    }
    /* funde cadeias de nós (unitigs) mantendo os mesmos haplótipos */
    compact() {
      let changed = true;
      while (changed) {
        changed = false;
        const outs = new Map(), ins = new Map();
        this.edges.forEach((e) => {
          if (e.fo !== '+' || e.to_ !== '+') return;
          (outs.get(e.from) || outs.set(e.from, []).get(e.from)).push(e.to);
          (ins.get(e.to) || ins.set(e.to, []).get(e.to)).push(e.from);
        });
        const oriented = new Set();
        this.haps.forEach((h) => h.steps.forEach((s) => { if (s.o === '-') oriented.add(s.node); }));
        for (const e of this.edges) {
          const a = e.from, b = e.to;
          if (a === b || oriented.has(a) || oriented.has(b)) continue;
          if ((outs.get(a) || []).length !== 1 || (ins.get(b) || []).length !== 1) continue;
          if (this.edges.some((x) => (x.from === a || x.to === a || x.from === b || x.to === b) && (x.fo === '-' || x.to_ === '-'))) continue;
          // todos os haplótipos que passam por a seguem para b e vice-versa
          let ok = true;
          for (const h of this.haps) {
            const st = h.steps;
            for (let i = 0; i < st.length && ok; i++) {
              if (st[i].node === a && (i + 1 >= st.length || st[i + 1].node !== b)) ok = false;
              if (st[i].node === b && (i === 0 || st[i - 1].node !== a)) ok = false;
            }
            if (!ok) break;
          }
          if (!ok) continue;
          const na = this.nodes.get(a), nb = this.nodes.get(b);
          na.label += nb.label;
          this.haps.forEach((h) => { h.steps = h.steps.filter((s) => s.node !== b); });
          this.edges = this.edges.filter((x) => !(x.from === a && x.to === b));
          this.edges.forEach((x) => { if (x.from === b) x.from = a; });
          this.nodes.delete(b);
          changed = true;
          break;
        }
      }
    }
    renumber() {
      // ordena nós pela primeira aparição nos haplótipos
      const order = [];
      const seen = new Set();
      this.haps.forEach((h) => h.steps.forEach((s) => { if (!seen.has(s.node)) { seen.add(s.node); order.push(s.node); } }));
      this.nodes.forEach((_, id) => { if (!seen.has(id)) order.push(id); });
      const map = new Map(order.map((id, i) => [id, String(i + 1)]));
      const nodes = new Map();
      order.forEach((id) => { const n = this.nodes.get(id); n.id = map.get(id); nodes.set(n.id, n); });
      this.nodes = nodes;
      this.edges.forEach((e) => { e.from = map.get(e.from); e.to = map.get(e.to); });
      this.haps.forEach((h) => h.steps.forEach((s) => { s.node = map.get(s.node); }));
      this.nextId = order.length + 1;
    }

    /* ---------- layout em camadas (Sugiyama simplificado) ---------- */
    layout() {
      const ids = [...this.nodes.keys()];
      if (!ids.length) return;
      const succ = new Map(ids.map((i) => [i, []]));
      const pred = new Map(ids.map((i) => [i, []]));
      // ordem de prioridade: aparição nos haplótipos
      const firstSeen = new Map();
      let c = 0;
      this.haps.forEach((h) => h.steps.forEach((s) => { if (!firstSeen.has(s.node)) firstSeen.set(s.node, c++); }));
      ids.forEach((i) => { if (!firstSeen.has(i)) firstSeen.set(i, c++); });
      // DFS para remover arestas de retorno (ciclos)
      const state = new Map();
      const back = new Set();
      const sortedIds = ids.slice().sort((a, b) => firstSeen.get(a) - firstSeen.get(b));
      const adj = new Map(ids.map((i) => [i, []]));
      this.edges.forEach((e, ei) => adj.get(e.from).push([e.to, ei]));
      const dfs = (u) => {
        const stack = [[u, 0]];
        state.set(u, 1);
        while (stack.length) {
          const top = stack[stack.length - 1];
          const list = adj.get(top[0]);
          if (top[1] < list.length) {
            const [v, ei] = list[top[1]++];
            if (state.get(v) === 1) back.add(ei);
            else if (!state.get(v)) { state.set(v, 1); stack.push([v, 0]); }
          } else { state.set(top[0], 2); stack.pop(); }
        }
      };
      sortedIds.forEach((i) => { if (!state.get(i)) dfs(i); });
      this.edges.forEach((e, ei) => {
        if (back.has(ei) || e.from === e.to) return;
        succ.get(e.from).push(e.to); pred.get(e.to).push(e.from);
      });
      // longest path rank
      const indeg = new Map(ids.map((i) => [i, pred.get(i).length]));
      const rank = new Map(ids.map((i) => [i, 0]));
      const q = sortedIds.filter((i) => indeg.get(i) === 0);
      while (q.length) {
        const u = q.shift();
        succ.get(u).forEach((v) => {
          rank.set(v, Math.max(rank.get(v), rank.get(u) + 1));
          indeg.set(v, indeg.get(v) - 1);
          if (indeg.get(v) === 0) q.push(v);
        });
      }
      const maxR = Math.max(...rank.values());
      const layers = Array.from({ length: maxR + 1 }, () => []);
      sortedIds.forEach((i) => layers[rank.get(i)].push(i));
      // barycenter
      const posIn = new Map();
      const setPos = () => layers.forEach((L) => L.forEach((id, k) => posIn.set(id, k - (L.length - 1) / 2)));
      setPos();
      for (let it = 0; it < 6; it++) {
        const dir = it % 2 === 0;
        const range = dir ? layers.map((_, i) => i) : layers.map((_, i) => layers.length - 1 - i);
        range.forEach((li) => {
          const L = layers[li];
          const bc = new Map(L.map((id) => {
            const nb = dir ? pred.get(id) : succ.get(id);
            if (!nb.length) return [id, posIn.get(id)];
            return [id, nb.reduce((s, x) => s + posIn.get(x), 0) / nb.length];
          }));
          L.sort((a, b) => bc.get(a) - bc.get(b) || firstSeen.get(a) - firstSeen.get(b));
          L.forEach((id, k) => posIn.set(id, k - (L.length - 1) / 2));
        });
      }
      let x = 0;
      layers.forEach((L) => {
        const w = Math.max(...L.map((id) => RA.nodeWidth(this.nodes.get(id).label)));
        L.forEach((id, k) => {
          const n = this.nodes.get(id);
          n.x = x + (w - RA.nodeWidth(n.label)) / 2;
          n.y = (k - (L.length - 1) / 2) * 96;
        });
        x += w + 74;
      });
    }
  }
  RA.Model = Model;

  RA.CHAR_W = 13;
  RA.MAX_SHOWN = 36;
  RA.nodeWidth = (label) => Math.max(40, Math.min(label.length, RA.MAX_SHOWN) * RA.CHAR_W + 22 + (label.length > RA.MAX_SHOWN ? 26 : 0));
  RA.NODE_H = 40;

  function parseFasta(text) {
    const recs = [];
    let cur = null;
    text.split(/\r?\n/).forEach((line) => {
      line = line.trim();
      if (!line) return;
      if (line[0] === '>') { cur = { name: line.slice(1).trim().split(/\s+/)[0] || 'hap' + (recs.length + 1), seq: '' }; recs.push(cur); }
      else {
        if (!cur) { cur = { name: 'hap' + (recs.length + 1), seq: '' }; recs.push(cur); }
        cur.seq += line.replace(/\s+/g, '');
      }
    });
    if (recs.length === 1 && !/^>/.test(text.trim())) {
      // uma linha por sequência sem cabeçalho
      return text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((s, i) => ({ name: 'hap' + (i + 1), seq: s }));
    }
    return recs;
  }
  RA.parseFasta = parseFasta;

  /* ---------- Simulador de reads recombinantes (como no artigo) ---------- */
  RA.simulateRead = function (model, opt) {
    const rnd = RA.rng(opt.seed || Date.now());
    const haps = model.haps.filter((h) => h.steps.length);
    if (!haps.length) throw new Error('Defina ao menos um haplótipo.');
    const chars = haps.map((h) => model.hapChars(h));
    const vmap = new Map();
    chars.forEach((cs, p) => cs.forEach((c, u) => {
      const k = c.node + ':' + c.off + ':' + c.o;
      if (!vmap.has(k)) vmap.set(k, []);
      vmap.get(k).push([p, u]);
    }));
    let p = Math.floor(rnd() * haps.length);
    if (opt.startHap != null && opt.startHap >= 0 && opt.startHap < haps.length) p = opt.startHap;
    let u = 0;
    let need = opt.recs || 0;
    const segs = [{ hap: haps[p].name, p, from: 0 }];
    const truth = []; // breakpoints
    let seq = '';
    const visited = [];
    let guard = 0;
    while (u < chars[p].length && guard++ < 1e6) {
      const c = chars[p][u];
      seq += c.ch;
      visited.push({ p, u });
      if (need > 0) {
        const remain = chars[p].length - u;
        const alts = (vmap.get(c.node + ':' + c.off + ':' + c.o) || []).filter(([q]) => q !== p);
        // probabilidade de trocar cresce para espalhar as recombinações
        const prob = Math.min(1, (need + 0.5) / Math.max(1, remain * 0.8));
        if (alts.length && u > 0 && rnd() < prob) {
          const [q, uq] = alts[Math.floor(rnd() * alts.length)];
          // só troca se o haplótipo destino diverge adiante (senão a troca é invisível)
          const diverge = chars[q].slice(uq + 1, uq + 40).map((x) => x.ch).join('') !== chars[p].slice(u + 1, u + 40).map((x) => x.ch).join('');
          if (diverge) {
            truth.push({ from: haps[p].name, to: haps[q].name, node: c.node, qpos: seq.length });
            segs[segs.length - 1].to = seq.length;
            segs.push({ hap: haps[q].name, p: q, from: seq.length });
            p = q; u = uq; need--;
          }
        }
      }
      u++;
    }
    segs[segs.length - 1].to = seq.length;
    let clean = seq;
    // trecho (para modo semiglobal)
    if (opt.substring && clean.length > 8) {
      const len = Math.max(6, Math.min(clean.length, opt.subLen || Math.floor(clean.length * 0.6)));
      const st = Math.floor(rnd() * (clean.length - len + 1));
      clean = clean.slice(st, st + len);
      truth.forEach((t) => { t.qpos -= st; });
    }
    // erros: substituições, inserções e deleções na mesma proporção
    const alpha = 'ACGT';
    let out = '';
    let nerr = 0;
    for (let i = 0; i < clean.length; i++) {
      if (rnd() < (opt.err || 0)) {
        nerr++;
        const t = rnd();
        if (t < 1 / 3) { let b; do { b = alpha[Math.floor(rnd() * 4)]; } while (b === clean[i]); out += b; }
        else if (t < 2 / 3) { out += clean[i] + alpha[Math.floor(rnd() * 4)]; }
        // deleção: não emite
      } else out += clean[i];
    }
    return { query: out, clean, segs, truth, nerr };
  };
})(window.RA);
