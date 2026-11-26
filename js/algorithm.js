/* RecAlign Visualizer — algoritmo: grafo de alinhamento G_A, heurísticas h_s / h_c, A* e Dijkstra */
window.RA = window.RA || {};
(function (RA) {
  'use strict';

  const vid = (c) => c.node + ':' + c.off + ':' + c.o;

  /* ---------- instância: haplótipos desenrolados + query ---------- */
  RA.buildInstance = function (model, query) {
    const haps = model.haps
      .map((h, idx) => ({ h, idx }))
      .filter((x) => x.h.steps.length > 0)
      .map(({ h, idx }) => {
        const chars = model.hapChars(h);
        return { name: h.name, color: h.color, modelIdx: idx, chars, str: chars.map((c) => c.ch).join('') };
      })
      .filter((h) => h.chars.length > 0);
    const Q = RA.cleanSeq(query);
    const vmap = new Map();
    haps.forEach((h, p) => h.chars.forEach((c, u) => {
      const k = vid(c);
      if (!vmap.has(k)) vmap.set(k, []);
      vmap.get(k).push([p, u]);
    }));
    // para cada (p,u): lista de (p',u') no mesmo vértice com p' != p
    const alts = haps.map((h, p) => h.chars.map((c) => (vmap.get(vid(c)) || []).filter(([q]) => q !== p)));
    const P = haps.length;
    const LM = P ? Math.max(...haps.map((h) => h.chars.length)) : 0;
    const n = Q.length;
    const inst = { haps, Q, n, P, LM, U: LM + 1, N1: n + 1, vmap, alts };
    inst.enc = (p, u, i, r) => (((r * P) + p) * inst.U + (u + 1)) * inst.N1 + i;
    inst.dec = (key) => {
      const i = key % inst.N1; let t = (key - i) / inst.N1;
      const uu = t % inst.U; t = (t - uu) / inst.U;
      const p = t % P; const r = (t - p) / P;
      return { p, u: uu - 1, i, r };
    };
    inst.totalStates = (R) => haps.reduce((s, h) => s + (h.chars.length + 1), 0) * (n + 1) * (R + 1);
    return inst;
  };

  /* ---------- seeds, matches, cadeias e heurísticas (Eq. 2 e Eq. 3) ---------- */
  RA.computeHeuristic = function (inst, k, rho, ed) {
    const { Q, n, P, haps } = inst;
    k = Math.max(1, k | 0);
    const S = Math.floor(n / k);
    const seeds = [];
    for (let i = 0; i < S; i++) seeds.push({ i, start: i * k, str: Q.substr(i * k, k) });
    const matches = [], chains = [], hasM = [], hasC = [];
    for (let p = 0; p < P; p++) {
      const str = haps[p].str;
      const ms = [];
      seeds.forEach((sd) => {
        let from = 0, idx;
        while ((idx = str.indexOf(sd.str, from)) !== -1) { ms.push({ u: idx, i: sd.i }); from = idx + 1; }
      });
      ms.sort((a, b) => a.u - b.u || a.i - b.i);
      const ch = longestChain(ms, k);
      ms.forEach((m) => { m.chained = ch.some((c) => c.u === m.u && c.i === m.i); });
      matches.push(ms); chains.push(ch);
      const hm = new Array(S).fill(false), hc = new Array(S).fill(false);
      ms.forEach((m) => { hm[m.i] = true; });
      ch.forEach((m) => { hc[m.i] = true; });
      hasM.push(hm); hasC.push(hc);
    }
    const dp = (has) => {
      const d = Array.from({ length: P }, () => new Array(S).fill(0));
      const choice = Array.from({ length: P }, () => new Array(S).fill(''));
      for (let i = S - 2; i >= 0; i--) {
        let best = Infinity, bestP = -1;
        for (let q = 0; q < P; q++) if (d[q][i + 1] < best) { best = d[q][i + 1]; bestP = q; }
        for (let p = 0; p < P; p++) {
          let v = ed + d[p][i + 1], c = 'edit';
          if (has[p][i + 1] && d[p][i + 1] <= v) { v = d[p][i + 1]; c = 'match'; }
          if (best + rho < v) { v = best + rho; c = 'rec:' + bestP; }
          d[p][i] = v; choice[p][i] = c;
        }
      }
      return { d, choice };
    };
    const s = dp(hasM), c = dp(hasC);
    return { k, S, seeds, matches, chains, hasM, hasC, ds: s.d, dc: c.d, dsChoice: s.choice, dcChoice: c.choice, rho, ed };
  };

  /* cadeia mais longa sob a ordem parcial <u1,i1> ≺ <u2,i2> sse u1+k-1 < u2 e i1 < i2 (variante de LIS) */
  function longestChain(ms, k) {
    const m = ms.length;
    if (!m) return [];
    const len = new Array(m).fill(1), pred = new Array(m).fill(-1);
    for (let b = 0; b < m; b++) {
      for (let a = 0; a < b; a++) {
        if (ms[a].u + k - 1 < ms[b].u && ms[a].i < ms[b].i && len[a] + 1 > len[b]) { len[b] = len[a] + 1; pred[b] = a; }
      }
    }
    let best = 0;
    for (let x = 1; x < m; x++) if (len[x] > len[best]) best = x;
    const out = [];
    for (let x = best; x !== -1; x = pred[x]) out.push({ u: ms[x].u, i: ms[x].i });
    return out.reverse();
  }

  /* ---------- heap binário (min) com desempate ---------- */
  class Heap {
    constructor() { this.a = []; }
    get size() { return this.a.length; }
    less(x, y) { return x.f < y.f || (x.f === y.f && (x.h < y.h || (x.h === y.h && x.seq < y.seq))); }
    push(e) {
      const a = this.a; a.push(e);
      let i = a.length - 1;
      while (i > 0) { const p = (i - 1) >> 1; if (this.less(a[i], a[p])) { [a[i], a[p]] = [a[p], a[i]]; i = p; } else break; }
    }
    pop() {
      const a = this.a; const top = a[0]; const last = a.pop();
      if (a.length) {
        a[0] = last; let i = 0;
        for (;;) {
          const l = 2 * i + 1, r = l + 1; let m = i;
          if (l < a.length && this.less(a[l], a[m])) m = l;
          if (r < a.length && this.less(a[r], a[m])) m = r;
          if (m === i) break;
          [a[i], a[m]] = [a[m], a[i]]; i = m;
        }
      }
      return top;
    }
  }
  RA.Heap = Heap;

  /* ---------- A* no grafo de alinhamento ----------
     estado (p,u,i,r): último caractere consumido do haplótipo p é u (-1 = fonte s),
     i caracteres da query consumidos, r recombinações usadas. */
  RA.runSearch = function (inst, H, o) {
    const t0 = performance.now();
    const { P, n, haps, Q } = inst;
    const R = Math.max(0, o.R | 0);
    const mis = +o.mis, indel = +o.indel, rho = +o.rho;
    const useH = o.heuristic !== 'none' && H && H.S > 0;
    let D = useH ? (o.heuristic === 'seed' ? H.ds : H.dc) : null;
    const skip = !!o.skip && H && H.S > 0;
    if (D && skip) D = D.map((a) => a.slice());
    const chainSet = haps.map((_, p) => new Set(skip ? H.chains[p].map((m) => m.u + ':' + m.i) : []));
    const k = H ? H.k : 1;
    const hOf = (p, i) => {
      if (!D) return 0;
      const s = Math.floor(i / k);
      return s < H.S ? D[p][s] : 0;
    };
    const record = o.record !== false;
    const recordLimit = o.recordLimit || 50000;
    const maxExpand = o.maxExpand || 2e6;
    const exhaustive = !!o.exhaustive;

    const g = new Map(), parent = new Map(), ptype = new Map();
    const closedAt = new Map(), openedAt = new Map(), gHist = new Map(), hAt = new Map();
    const heap = new Heap();
    let seq = 0, pushes = 0, stale = 0, reopen = 0;
    const steps = [];
    const penalties = [];
    let step = 0;

    const push = (key, gv, hv, par, type) => {
      const old = g.get(key);
      if (old !== undefined && old <= gv) return old === gv ? 'equal' : 'worse';
      const status = old === undefined ? 'new' : 'improved';
      g.set(key, gv); parent.set(key, par); ptype.set(key, type); hAt.set(key, hv);
      if (!openedAt.has(key)) openedAt.set(key, step);
      if (record) { let hs = gHist.get(key); if (!hs) gHist.set(key, (hs = [])); hs.push(step, gv); }
      if (closedAt.has(key) && status === 'improved') { closedAt.delete(key); reopen++; }
      heap.push({ f: gv + hv, h: hv, seq: seq++, key, g: gv });
      pushes++;
      return status;
    };

    // inicialização (arestas ŝ -> estados iniciais com custo 0)
    for (let p = 0; p < P; p++) {
      if (o.mode === 'semi') {
        for (let u = -1; u < haps[p].chars.length; u++) push(inst.enc(p, u, 0, 0), 0, hOf(p, 0), -1, 'src');
      } else push(inst.enc(p, -1, 0, 0), 0, hOf(p, 0), -1, 'src');
    }

    let target = -1;
    const closedLog = record ? [] : null;
    while (heap.size) {
      const e = heap.pop();
      if (g.get(e.key) !== e.g || closedAt.has(e.key)) { stale++; continue; }
      step++;
      closedAt.set(e.key, step);
      const st = inst.dec(e.key);
      const { p, u, i, r } = st;
      const L = haps[p].chars.length;
      const hv = hAt.get(e.key);
      const rec = record && steps.length < recordLimit ? { key: e.key, g: e.g, h: hv, f: e.g + hv, succ: [], qsize: heap.size } : null;
      if (closedLog) closedLog.push(e.key);

      const isTarget = i === n && (o.mode === 'semi' || u === L - 1);
      if (isTarget && !exhaustive) {
        target = e.key;
        if (rec) { rec.target = true; steps.push(rec); }
        break;
      }
      if (isTarget && exhaustive && target === -1) target = e.key;

      const add = (p2, u2, i2, r2, cost, type) => {
        const key = inst.enc(p2, u2, i2, r2);
        const hv2 = hOf(p2, i2);
        const status = push(key, e.g + cost, hv2, e.key, type);
        if (rec) rec.succ.push({ key, g: e.g + cost, h: hv2, cost, type, status });
      };

      // salto ao longo de um seed match encadeado (otimização da implementação)
      if (skip && i % k === 0 && i / k < H.S) {
        const sIdx = i / k;
        const mk = (u + 1) + ':' + sIdx;
        if (chainSet[p].has(mk) && u + k < L) {
          add(p, u + k, i + k, r, 0, 'S');
          chainSet[p].delete(mk);
          if (D) for (let l = 0; l < sIdx; l++) D[p][l] += H.ed;
          penalties.push({ step, p, seed: sIdx });
          if (rec) rec.penalty = { p, seed: sIdx };
        }
      }
      if (u + 1 < L) {
        const ch = haps[p].chars[u + 1].ch;
        if (i < n) add(p, u + 1, i + 1, r, ch === Q[i] ? 0 : mis, ch === Q[i] ? 'M' : 'X');
        add(p, u + 1, i, r, indel, 'D');
      }
      if (i < n) add(p, u, i + 1, r, indel, 'I');
      if (r < R && u >= 0) {
        const al = inst.alts[p][u];
        for (let a = 0; a < al.length; a++) add(al[a][0], al[a][1], i, r + 1, rho, 'R');
      }
      if (rec) steps.push(rec);
      if (step >= maxExpand) break;
    }
    const ms = performance.now() - t0;
    const res = {
      inst, H, opts: o, g, parent, ptype, closedAt, openedAt, gHist, hAt, steps, closedLog, penalties,
      expanded: step, pushes, stale, reopen, target, ms, truncated: steps.length >= recordLimit,
      hitLimit: step >= maxExpand && target === -1,
      totalStates: inst.totalStates(R),
    };
    if (target !== -1) res.alignment = RA.buildAlignment(inst, res, target);
    return res;
  };

  /* ---------- reconstrução do alinhamento ---------- */
  RA.buildAlignment = function (inst, res, target) {
    const { haps, Q } = inst;
    const chain = [];
    for (let x = target; x !== -1 && x !== undefined; x = res.parent.get(x)) chain.push(x);
    chain.reverse();
    const cols = [], recs = [], visits = [];
    let nm = 0, nx = 0, ni = 0, nd = 0;
    const k = res.H ? res.H.k : 1;
    const pushGraphChar = (p, u) => visits.push({ p, u, c: haps[p].chars[u] });
    for (let a = 1; a < chain.length; a++) {
      const A = inst.dec(chain[a - 1]), B = inst.dec(chain[a]);
      const t = res.ptype.get(chain[a]);
      if (t === 'M' || t === 'X') {
        const c = haps[B.p].chars[B.u];
        cols.push({ g: c.ch, q: Q[B.i - 1], op: t === 'M' ? '=' : 'X', p: B.p, u: B.u, i: B.i - 1, node: c.node });
        pushGraphChar(B.p, B.u);
        t === 'M' ? nm++ : nx++;
      } else if (t === 'D') {
        const c = haps[B.p].chars[B.u];
        cols.push({ g: c.ch, q: '-', op: 'D', p: B.p, u: B.u, i: B.i, node: c.node });
        pushGraphChar(B.p, B.u); nd++;
      } else if (t === 'I') {
        cols.push({ g: '-', q: Q[B.i - 1], op: 'I', p: B.p, u: B.u, i: B.i - 1 });
        ni++;
      } else if (t === 'R') {
        const c = haps[A.p].chars[A.u];
        recs.push({ fromP: A.p, toP: B.p, from: haps[A.p].name, to: haps[B.p].name, node: c.node, off: c.off, i: A.i, col: cols.length, uFrom: A.u, uTo: B.u });
      } else if (t === 'S') {
        for (let s = 1; s <= B.u - A.u; s++) {
          const c = haps[B.p].chars[A.u + s];
          cols.push({ g: c.ch, q: Q[A.i + s - 1], op: '=', p: B.p, u: A.u + s, i: A.i + s - 1, node: c.node, skip: true });
          pushGraphChar(B.p, A.u + s); nm++;
        }
      }
    }
    // caminho no grafo (visitas a nós)
    const walk = [];
    let prev = null;
    visits.forEach((v) => {
      const c = v.c;
      const cont = prev && prev.node === c.node && prev.o === c.o && c.pos === prev.pos + 1;
      if (!cont) walk.push({ node: c.node, o: c.o, startPos: c.pos, endPos: c.pos, p: v.p });
      else walk[walk.length - 1].endPos = c.pos;
      prev = c;
    });
    // CIGAR (grafo como referência: I = só na query, D = só no grafo)
    const runs = (ops) => {
      let s = '', last = '', cnt = 0;
      ops.forEach((op) => { if (op === last) cnt++; else { if (cnt) s += cnt + last; last = op; cnt = 1; } });
      if (cnt) s += cnt + last;
      return s;
    };
    const cigarEq = runs(cols.map((c) => c.op));
    const cigarM = runs(cols.map((c) => (c.op === '=' || c.op === 'X' ? 'M' : c.op)));
    const cost = res.g.get(target);
    const segments = [];
    // segmentos por haplótipo
    let cur = null;
    chain.forEach((key) => {
      const s = inst.dec(key);
      if (!cur || cur.p !== s.p) { cur = { p: s.p, name: haps[s.p].name, iFrom: s.i, iTo: s.i }; segments.push(cur); }
      cur.iTo = s.i;
    });
    return { chain, cols, recs, walk, nm, nx, ni, nd, cost, cigarEq, cigarM, segments, k };
  };

  RA.gafLine = function (inst, model, aln, name) {
    const nodeLen = (id) => (model.nodes.get(id) ? model.nodes.get(id).label.length : 0);
    const path = aln.walk.map((w) => (w.o === '-' ? '<' : '>') + w.node).join('');
    const pathLen = aln.walk.reduce((s, w) => s + nodeLen(w.node), 0);
    const pStart = aln.walk.length ? aln.walk[0].startPos : 0;
    const last = aln.walk[aln.walk.length - 1];
    const pEnd = aln.walk.length ? pathLen - nodeLen(last.node) + last.endPos + 1 : 0;
    const block = aln.cols.length;
    const rc = aln.recs.map((r) => `${r.from}>${r.to}@${r.node}:${r.i}`).join(',');
    return [name || 'query', inst.n, 0, inst.n, '+', path || '*', pathLen, pStart, pEnd, aln.nm, block, 255,
      `cg:Z:${aln.cigarEq || '*'}`, `AS:f:${aln.cost}`, `rc:Z:${rc || '*'}`].join('\t');
  };

  /* ---------- Dijkstra exaustivo para frente (M[v,i,p,r]) ou para trás (custo até o alvo h*) ---------- */
  RA.exactCosts = function (inst, o, backward) {
    const { P, n, haps, Q } = inst;
    const R = Math.max(0, o.R | 0);
    const mis = +o.mis, indel = +o.indel, rho = +o.rho;
    const dist = new Map();
    const heap = new Heap();
    let seq = 0;
    const relax = (key, d) => {
      const old = dist.get(key);
      if (old !== undefined && old <= d) return;
      dist.set(key, d);
      heap.push({ f: d, h: 0, seq: seq++, key, g: d });
    };
    if (!backward) {
      for (let p = 0; p < P; p++) {
        if (o.mode === 'semi') for (let u = -1; u < haps[p].chars.length; u++) relax(inst.enc(p, u, 0, 0), 0);
        else relax(inst.enc(p, -1, 0, 0), 0);
      }
    } else {
      for (let p = 0; p < P; p++) for (let r = 0; r <= R; r++) {
        if (o.mode === 'semi') for (let u = -1; u < haps[p].chars.length; u++) relax(inst.enc(p, u, n, r), 0);
        else relax(inst.enc(p, haps[p].chars.length - 1, n, r), 0);
      }
    }
    const done = new Set();
    while (heap.size) {
      const e = heap.pop();
      if (done.has(e.key) || dist.get(e.key) !== e.g) continue;
      done.add(e.key);
      const { p, u, i, r } = inst.dec(e.key);
      const L = haps[p].chars.length;
      if (!backward) {
        if (u + 1 < L) {
          const ch = haps[p].chars[u + 1].ch;
          if (i < n) relax(inst.enc(p, u + 1, i + 1, r), e.g + (ch === Q[i] ? 0 : mis));
          relax(inst.enc(p, u + 1, i, r), e.g + indel);
        }
        if (i < n) relax(inst.enc(p, u, i + 1, r), e.g + indel);
        if (r < R && u >= 0) inst.alts[p][u].forEach(([q, uq]) => relax(inst.enc(q, uq, i, r + 1), e.g + rho));
      } else {
        if (u >= 0) {
          const ch = haps[p].chars[u].ch;
          if (i >= 1) relax(inst.enc(p, u - 1, i - 1, r), e.g + (ch === Q[i - 1] ? 0 : mis));
          relax(inst.enc(p, u - 1, i, r), e.g + indel);
        }
        if (i >= 1) relax(inst.enc(p, u, i - 1, r), e.g + indel);
        if (r >= 1 && u >= 0) inst.alts[p][u].forEach(([q, uq]) => relax(inst.enc(q, uq, i, r - 1), e.g + rho));
      }
    }
    return dist;
  };

  /* verifica h <= h* (admissibilidade) em todos os estados */
  RA.checkAdmissible = function (inst, H, o, which) {
    const back = RA.exactCosts(inst, o, true);
    const D = which === 'seed' ? H.ds : H.dc;
    let viol = 0, total = 0, maxOver = 0, sumGap = 0;
    const perCell = [];
    back.forEach((hstar, key) => {
      const { p, i } = inst.dec(key);
      const s = Math.floor(i / H.k);
      const h = s < H.S ? D[p][s] : 0;
      total++;
      sumGap += hstar - h;
      if (h > hstar + 1e-9) { viol++; maxOver = Math.max(maxOver, h - hstar); if (perCell.length < 200) perCell.push({ key, h, hstar }); }
    });
    return { viol, total, maxOver, meanGap: total ? sumGap / total : 0, examples: perCell, back };
  };
})(window.RA);
