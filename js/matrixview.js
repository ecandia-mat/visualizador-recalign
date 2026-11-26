/* RecAlign Visualizer — visualização do grafo de alinhamento G_A como matrizes M[v,i,p,r] */
window.RA = window.RA || {};
(function (RA) {
  'use strict';
  const CS = 20; // tamanho da célula (unidades de mundo)
  const GAP = 56;
  const HEAD = 46;
  const LEFT = 34;

  class MatrixView {
    constructor(canvas, app) {
      this.cv = canvas;
      this.ctx = canvas.getContext('2d');
      this.app = app;
      this.view = { x: 20, y: 10, s: 1 };
      this.valueMode = 'g';
      this.showExact = false;
      this.follow = true;
      this.selectedKey = null;
      this.bind();
    }
    get res() { return this.app.result; }
    layout() {
      const res = this.res;
      if (!res) return null;
      const inst = res.inst;
      const R = res.opts.R;
      const blockW = (inst.n + 1) * CS;
      const rowsY = [];
      let y = HEAD;
      inst.haps.forEach((h) => { rowsY.push(y); y += (h.chars.length + 1) * CS + GAP; });
      const colsX = [];
      for (let r = 0; r <= R; r++) colsX.push(LEFT + r * (blockW + GAP + LEFT));
      return { inst, R, blockW, rowsY, colsX, W: colsX[R] + blockW + 20, H: y };
    }
    cellPos(L, p, u, i, r) { return { x: L.colsX[r] + i * CS, y: L.rowsY[p] + (u + 1) * CS }; }
    fit() {
      const L = this.layout();
      if (!L) return;
      const w = this.cv.clientWidth, h = this.cv.clientHeight;
      const s = Math.min(2.2, Math.max(0.03, Math.min(w / L.W, h / L.H)));
      this.view = { s, x: (w - L.W * s) / 2, y: Math.max(4, (h - L.H * s) / 2) };
      this.draw();
    }
    centerOn(key) {
      const L = this.layout();
      if (!L) return;
      const d = L.inst.dec(key);
      const c = this.cellPos(L, d.p, d.u, d.i, d.r);
      const w = this.cv.clientWidth, h = this.cv.clientHeight;
      const sx = c.x * this.view.s + this.view.x, sy = c.y * this.view.s + this.view.y;
      if (sx < 40 || sy < 40 || sx > w - 40 || sy > h - 40) {
        this.view.x = w / 2 - c.x * this.view.s;
        this.view.y = h / 2 - c.y * this.view.s;
      }
    }
    resize() {
      const dpr = window.devicePixelRatio || 1;
      const w = this.cv.clientWidth, h = this.cv.clientHeight;
      if (this.cv.width !== Math.round(w * dpr) || this.cv.height !== Math.round(h * dpr)) {
        this.cv.width = Math.round(w * dpr); this.cv.height = Math.round(h * dpr);
      }
      return dpr;
    }
    gAt(key, t) {
      const hs = this.res.gHist.get(key);
      if (!hs) return this.res.g.get(key);
      let v;
      for (let a = 0; a < hs.length; a += 2) { if (hs[a] <= t) v = hs[a + 1]; else break; }
      return v;
    }
    draw() {
      if (this.needsFit && this.res && this.cv.clientWidth > 0 && this.cv.clientHeight > 0) {
        this.needsFit = false;
        this.fit();
        return;
      }
      const ctx = this.ctx;
      const dpr = this.resize();
      const W = this.cv.clientWidth, Hh = this.cv.clientHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const css = getComputedStyle(document.documentElement);
      const col = (n) => css.getPropertyValue(n).trim();
      ctx.fillStyle = col('--panel');
      ctx.fillRect(0, 0, W, Hh);
      const res = this.res;
      if (!res) {
        ctx.fillStyle = col('--muted');
        ctx.font = '14px Inter, system-ui, sans-serif';
        ctx.fillText('Execute o alinhamento para ver o grafo de alinhamento G_A.', 20, 30);
        return;
      }
      const L = this.layout();
      const { inst } = L;
      const t = this.app.t;
      const v = this.view;
      ctx.setTransform(dpr * v.s, 0, 0, dpr * v.s, dpr * v.x, dpr * v.y);
      const s = v.s;
      const vis = (x, y, w, h) => x * s + v.x < W && (x + w) * s + v.x > 0 && y * s + v.y < Hh && (y + h) * s + v.y > 0;
      const fg = col('--text'), muted = col('--muted'), line = col('--line'), grid = col('--grid');
      const showText = CS * s >= 15;
      const showLabels = CS * s >= 7;

      // blocos
      const lateTitles = [];
      for (let r = 0; r <= L.R; r++) {
        inst.haps.forEach((h, p) => {
          const x0 = L.colsX[r], y0 = L.rowsY[p];
          const bw = L.blockW, bh = (h.chars.length + 1) * CS;
          if (!vis(x0 - LEFT, y0 - HEAD, bw + LEFT, bh + HEAD)) return;
          ctx.fillStyle = col('--panel-2');
          ctx.fillRect(x0, y0, bw, bh);
          ctx.strokeStyle = h.color; ctx.lineWidth = 2 / s;
          ctx.strokeRect(x0, y0, bw, bh);
          // título (fora do bloco quando há espaço, senão numa etiqueta dentro do canto)
          ctx.font = `600 ${12 / s}px Inter, system-ui, sans-serif`;
          const title = `${h.name} · r = ${r}`;
          const tw = ctx.measureText(title).width;
          if (showLabels) {
            ctx.fillStyle = h.color;
            ctx.fillText(title, x0, y0 - CS * 1.25);
          } else if (tw < bw * 0.95) lateTitles.push({ title, tw, x0, y0, color: h.color });
          if (CS * s >= 4) {
            ctx.strokeStyle = grid; ctx.lineWidth = 1 / s;
            ctx.beginPath();
            for (let i = 1; i <= inst.n; i++) { ctx.moveTo(x0 + i * CS, y0); ctx.lineTo(x0 + i * CS, y0 + bh); }
            for (let u = 1; u <= h.chars.length; u++) { ctx.moveTo(x0, y0 + u * CS); ctx.lineTo(x0 + bw, y0 + u * CS); }
            ctx.stroke();
          }
          if (showLabels) {
            ctx.font = `600 ${CS * 0.6}px "JetBrains Mono", ui-monospace, monospace`;
            ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
            ctx.fillStyle = muted;
            ctx.fillText('ε', x0 + CS / 2, y0 - CS / 2);
            ctx.fillText('s', x0 - CS / 2, y0 + CS / 2);
            for (let i = 0; i < inst.n; i++) { ctx.fillStyle = fg; ctx.fillText(inst.Q[i], x0 + (i + 1.5) * CS, y0 - CS / 2); }
            h.chars.forEach((c, u) => { ctx.fillStyle = fg; ctx.fillText(c.ch, x0 - CS / 2, y0 + (u + 1.5) * CS); });
            ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
          }
        });
      }

      // estados (abertos/fechados até o passo t)
      const hasT = (m, key) => { const x = m.get(key); return x !== undefined && x <= t; };
      const finalShown = t >= this.app.T;
      res.openedAt.forEach((op, key) => {
        if (op > t) return;
        const d = inst.dec(key);
        const c = this.cellPos(L, d.p, d.u, d.i, d.r);
        if (!vis(c.x, c.y, CS, CS)) return;
        const closed = hasT(res.closedAt, key);
        ctx.fillStyle = closed ? inst.haps[d.p].color : col('--open');
        ctx.globalAlpha = closed ? 0.42 : 0.75;
        ctx.fillRect(c.x + 1 / s, c.y + 1 / s, CS - 2 / s, CS - 2 / s);
        ctx.globalAlpha = 1;
      });
      // valores exatos (Dijkstra completo) nas células não visitadas
      const exact = this.app.exact;
      if (showText) {
        ctx.font = `${CS * 0.42}px "JetBrains Mono", ui-monospace, monospace`;
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        const fmt = (x) => (x === undefined || x === null || !isFinite(x) ? '' : (Math.round(x * 10) / 10).toString());
        if (this.showExact && exact) {
          ctx.fillStyle = muted;
          const src = this.valueMode === 'hstar' ? exact.back : exact.fwd;
          if (src) src.forEach((val, key) => {
            const o = res.openedAt.get(key);
            if (o !== undefined && o <= t) return;
            const d = inst.dec(key);
            const c = this.cellPos(L, d.p, d.u, d.i, d.r);
            if (!vis(c.x, c.y, CS, CS)) return;
            ctx.fillText(fmt(val), c.x + CS / 2, c.y + CS / 2 + 0.5);
          });
        }
        ctx.fillStyle = fg;
        res.openedAt.forEach((op, key) => {
          if (op > t) return;
          const d = inst.dec(key);
          const c = this.cellPos(L, d.p, d.u, d.i, d.r);
          if (!vis(c.x, c.y, CS, CS)) return;
          let val;
          const g = this.gAt(key, t);
          const h = res.hAt.get(key) || 0;
          if (this.valueMode === 'g') val = g;
          else if (this.valueMode === 'h') val = h;
          else if (this.valueMode === 'f') val = g + h;
          else if (this.valueMode === 'M' && exact) val = exact.fwd.get(key);
          else if (this.valueMode === 'hstar' && exact) val = exact.back.get(key);
          else if (this.valueMode === 'step') val = res.closedAt.get(key) <= t ? res.closedAt.get(key) : '';
          ctx.fillText(fmt(val), c.x + CS / 2, c.y + CS / 2 + 0.5);
        });
        ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
      }

      const center = (key) => { const d = inst.dec(key); const c = this.cellPos(L, d.p, d.u, d.i, d.r); return { x: c.x + CS / 2, y: c.y + CS / 2, d }; };
      const arrow = (a, b, color, w, dash, curved) => {
        ctx.strokeStyle = color; ctx.lineWidth = w / s; ctx.setLineDash(dash ? dash.map((x) => x / s) : []);
        ctx.beginPath(); ctx.moveTo(a.x, a.y);
        if (curved) { const mx = (a.x + b.x) / 2 + 30, my = (a.y + b.y) / 2; ctx.quadraticCurveTo(mx, my, b.x, b.y); }
        else ctx.lineTo(b.x, b.y);
        ctx.stroke(); ctx.setLineDash([]);
        const ang = curved ? Math.atan2(b.y - (a.y + b.y) / 2, b.x - ((a.x + b.x) / 2 + 30)) : Math.atan2(b.y - a.y, b.x - a.x);
        const hl = 6 / s;
        ctx.fillStyle = color; ctx.beginPath();
        ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - hl * Math.cos(ang - 0.45), b.y - hl * Math.sin(ang - 0.45));
        ctx.lineTo(b.x - hl * Math.cos(ang + 0.45), b.y - hl * Math.sin(ang + 0.45));
        ctx.closePath(); ctx.fill();
      };

      // caminho final
      if (finalShown && res.alignment) {
        const ch = res.alignment.chain;
        for (let a = 1; a < ch.length; a++) {
          const A = center(ch[a - 1]), B = center(ch[a]);
          const isRec = res.ptype.get(ch[a]) === 'R';
          arrow(A, B, isRec ? col('--rec') : col('--path'), isRec ? 3 : 3.2, isRec ? [6, 4] : null, isRec);
        }
      }
      // caminho até o estado selecionado
      if (this.selectedKey != null && res.parent.has(this.selectedKey)) {
        let x = this.selectedKey; let guard = 0;
        while (res.parent.get(x) !== -1 && res.parent.get(x) !== undefined && guard++ < 1e5) {
          const pa = res.parent.get(x);
          arrow(center(pa), center(x), col('--sel'), 2, [3, 3], res.ptype.get(x) === 'R');
          x = pa;
        }
        const c = center(this.selectedKey);
        ctx.strokeStyle = col('--sel'); ctx.lineWidth = 3 / s;
        ctx.strokeRect(c.x - CS / 2, c.y - CS / 2, CS, CS);
      }
      // passo atual: estado expandido + sucessores
      const st = this.app.currentStep();
      if (st) {
        const A = center(st.key);
        st.succ.forEach((sc) => {
          const B = center(sc.key);
          const color = sc.type === 'R' ? col('--rec') : sc.type === 'S' ? col('--path') : sc.status === 'new' || sc.status === 'improved' ? fg : muted;
          arrow(A, B, color, 1.6, sc.status === 'new' || sc.status === 'improved' ? null : [2, 3], sc.type === 'R');
        });
        ctx.strokeStyle = col('--cur'); ctx.lineWidth = 3.5 / s;
        ctx.strokeRect(A.x - CS / 2, A.y - CS / 2, CS, CS);
      }
      ctx.font = `600 ${12 / s}px Inter, system-ui, sans-serif`;
      lateTitles.forEach((tt) => {
        const pad = 4 / s;
        ctx.fillStyle = col('--panel');
        ctx.globalAlpha = 0.9;
        ctx.fillRect(tt.x0 + 2 / s, tt.y0 + 2 / s, tt.tw + 2 * pad, 18 / s);
        ctx.globalAlpha = 1;
        ctx.fillStyle = tt.color;
        ctx.fillText(tt.title, tt.x0 + 2 / s + pad, tt.y0 + 15 / s);
      });
      ctx.setTransform(1, 0, 0, 1, 0, 0);
    }
    hit(cx, cy) {
      const L = this.layout();
      if (!L) return null;
      const r0 = this.cv.getBoundingClientRect();
      const x = (cx - r0.left - this.view.x) / this.view.s, y = (cy - r0.top - this.view.y) / this.view.s;
      for (let r = 0; r <= L.R; r++) {
        const x0 = L.colsX[r];
        if (x < x0 || x >= x0 + L.blockW) continue;
        for (let p = 0; p < L.inst.P; p++) {
          const y0 = L.rowsY[p], bh = (L.inst.haps[p].chars.length + 1) * CS;
          if (y < y0 || y >= y0 + bh) continue;
          const i = Math.floor((x - x0) / CS), u = Math.floor((y - y0) / CS) - 1;
          return { p, u, i, r, key: L.inst.enc(p, u, i, r) };
        }
      }
      return null;
    }
    bind() {
      const cv = this.cv;
      let drag = null;
      cv.addEventListener('pointerdown', (ev) => {
        cv.setPointerCapture(ev.pointerId);
        drag = { sx: ev.clientX, sy: ev.clientY, vx: this.view.x, vy: this.view.y, moved: false };
      });
      cv.addEventListener('pointermove', (ev) => {
        if (drag) {
          const dx = ev.clientX - drag.sx, dy = ev.clientY - drag.sy;
          if (Math.abs(dx) + Math.abs(dy) > 3) drag.moved = true;
          this.view.x = drag.vx + dx; this.view.y = drag.vy + dy;
          this.follow = false;
          this.app.syncFollow && this.app.syncFollow();
          this.draw();
          return;
        }
        const h = this.hit(ev.clientX, ev.clientY);
        if (h && this.res) this.app.tip(this.app.stateTooltip(h.key), ev);
        else this.app.tip(null);
      });
      cv.addEventListener('pointerup', (ev) => {
        if (drag && !drag.moved) {
          const h = this.hit(ev.clientX, ev.clientY);
          this.selectedKey = h ? h.key : null;
          this.app.onStateSelected(this.selectedKey);
          this.draw();
        }
        drag = null;
      });
      cv.addEventListener('pointerleave', () => this.app.tip(null));
      cv.addEventListener('wheel', (ev) => {
        ev.preventDefault();
        const r = cv.getBoundingClientRect();
        const px = ev.clientX - r.left, py = ev.clientY - r.top;
        const s = Math.min(6, Math.max(0.02, this.view.s * Math.exp(-ev.deltaY * 0.0015)));
        const k = s / this.view.s;
        this.view.x = px - (px - this.view.x) * k;
        this.view.y = py - (py - this.view.y) * k;
        this.view.s = s;
        this.draw();
      }, { passive: false });
    }
  }
  RA.MatrixView = MatrixView;
})(window.RA);
