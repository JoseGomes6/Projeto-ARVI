/* THE DARK ROOM — notas do jogador, mostradas no ecrã do telemóvel que tem na mão esquerda.
 * As pistas encontradas não ficam à vista no ecrã do jogo: ficam guardadas no telemóvel, que o jogador consulta
 * quando quer (nos óculos: olhar para o telemóvel; no computador: tecla N). O telemóvel só mostra o que já foi
 * encontrado, cada número na sua posição; juntar as peças continua a ser trabalho do jogador.
 * O telemóvel é um objeto 3D (modelo em HTML, #phone; comportamento em js/components/hand-phone.js).
 * Este módulo decide que mosaicos mostrar e desenha-os. (Mantém o nome DR.book: o resto do jogo usa-o.) */
(function () {
  const DR = window.DR;
  const INK = '#f2ede6', DIM = '#6f6b66', RED = '#d0242c';
  const img = (key) => DR.textures.glyph(key).canvas;
  const two = (n) => String(n).padStart(2, '0');
  const hhmm = () => { const d = new Date(); return two(d.getHours()) + ':' + two(d.getMinutes()); };

  /** Mosaicos do nível atual: as 4 posições do código (nível 1), os 4 fragmentos (2) ou símbolos e ligações (3). */
  function tiles() {
    const st = DR.state, L = Math.max(1, st.level || 1);
    const notes = st.notes.filter((n) => n.level === L);
    const out = [];
    if (L === 1) for (let p = 1; p <= 4; p++) { const n = notes.find((k) => k.kind === 'digit' && k.dots === p); out.push({ t: 'digit', pos: p, value: n ? n.value : null }); }
    else if (L === 2) for (let i = 1; i <= 4; i++) { const n = notes.find((k) => k.kind === 'fragment' && k.dots === i); out.push({ t: 'frag', idx: i, sym: n ? n.sym : null }); }
    else {
      const syms = notes.filter((k) => k.kind === 'symbol'), rels = notes.filter((k) => k.kind === 'relation');
      for (let i = 0; i < 5; i++) out.push({ t: 'sym', sym: syms[i] ? syms[i].sym : null });
      for (let i = 0; i < 3; i++) out.push({ t: 'rel', a: rels[i] ? rels[i].a : null, b: rels[i] ? rels[i].b : null });
    }
    out.push({ t: 'status', found: (st.levelClues && st.levelClues[L]) || 0, total: (st.levelTotals && st.levelTotals[L]) || out.length });
    return out;
  }

  /** Um mosaico arredondado, com relevo e a faixa de cor em baixo (vermelha quando já tem pista). */
  function tile(g, x, y, s, lit) {
    const r = s * 0.16;
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.roundRect(x + 3, y + 8, s, s, r); g.fill();             // sombra
    g.fillStyle = lit ? '#7a1016' : '#2a2a2d'; g.beginPath(); g.roundRect(x, y + 6, s, s, r); g.fill();      // aresta de baixo
    const grd = g.createLinearGradient(0, y, 0, y + s);
    grd.addColorStop(0, '#3a3b40'); grd.addColorStop(1, '#1e1f23');
    g.fillStyle = grd; g.beginPath(); g.roundRect(x, y, s, s, r); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 2; g.stroke();
  }

  function drawTile(g, d, x, y, s) {
    const known = d.t === 'status' || (d.t === 'digit' ? d.value != null : d.t === 'rel' ? !!d.a : !!d.sym);
    tile(g, x, y, s, known && d.t !== 'status');
    g.textAlign = 'center'; g.textBaseline = 'middle';
    const cx = x + s / 2, cy = y + s / 2;
    if (d.t === 'digit') {
      g.fillStyle = RED; g.font = `700 ${s * 0.17}px Arial`; g.textAlign = 'left'; g.fillText(d.pos + '.º', x + s * 0.1, y + s * 0.16);
      g.textAlign = 'center'; g.fillStyle = known ? INK : DIM; g.font = `700 ${s * 0.56}px "Courier New", monospace`;
      g.fillText(known ? String(d.value) : '?', cx, cy + s * 0.06);
    } else if (d.t === 'frag') {
      if (known) g.drawImage(img('sym:' + d.sym), x + s * 0.16, y + s * 0.12, s * 0.68, s * 0.68);
      else { g.fillStyle = DIM; g.font = `700 ${s * 0.5}px Arial`; g.fillText('?', cx, cy - s * 0.04); }
      g.fillStyle = known ? INK : DIM; g.font = `600 ${s * 0.13}px Arial`; g.fillText('cubo ' + d.idx, cx, y + s * 0.88);
    } else if (d.t === 'sym') {
      if (known) g.drawImage(img('sym:' + d.sym), x + s * 0.12, y + s * 0.12, s * 0.76, s * 0.76);
      else { g.fillStyle = DIM; g.font = `700 ${s * 0.5}px Arial`; g.fillText('?', cx, cy); }
    } else if (d.t === 'rel') {
      if (known) {
        const q = s * 0.38;
        g.drawImage(img('sym:' + d.a), x + s * 0.06, cy - q / 2, q, q);
        g.drawImage(img('sym:' + d.b), x + s * 0.56, cy - q / 2, q, q);
        g.fillStyle = RED; g.font = `700 ${s * 0.22}px Arial`; g.fillText('→', cx, cy);
      } else { g.fillStyle = DIM; g.font = `700 ${s * 0.3}px Arial`; g.fillText('? → ?', cx, cy); }
    } else {                                                     // hora + contagem
      g.fillStyle = INK; g.font = `700 ${s * 0.27}px "Courier New", monospace`; g.fillText(hhmm(), cx, y + s * 0.36);
      g.fillStyle = RED; g.font = `700 ${s * 0.2}px Arial`; g.fillText(d.found + ' / ' + d.total, cx, y + s * 0.68);
    }
  }

  DR.book = {
    tiles,
    COLS: 3, TILE: 220, GAP: 26,
    /** Tamanho do canvas para n mosaicos. */
    size(n) { const rows = Math.ceil(n / this.COLS); return { w: this.COLS * this.TILE + (this.COLS + 1) * this.GAP, h: rows * this.TILE + (rows + 1) * this.GAP + 10 }; },
    /** Desenha a grelha de mosaicos no canvas (o fundo fica transparente: os mosaicos flutuam). */
    draw(canvas) {
      const T = tiles(), sz = this.size(T.length), g = canvas.getContext('2d');
      if (canvas.width !== sz.w || canvas.height !== sz.h) { canvas.width = sz.w; canvas.height = sz.h; }
      g.clearRect(0, 0, sz.w, sz.h);
      T.forEach((d, i) => drawTile(g, d, this.GAP + (i % this.COLS) * (this.TILE + this.GAP), this.GAP + Math.floor(i / this.COLS) * (this.TILE + this.GAP), this.TILE));
      return sz;
    },
    /** Ecrã do telemóvel (canvas em pé). Acordado: barra de estado, nível, contagem e os mosaicos em 2 colunas.
     *  A dormir: ecrã bloqueado, só com as horas e a contagem. */
    drawPhone(canvas, awake) {
      const g = canvas.getContext('2d'), W = canvas.width, H = canvas.height, st = DR.state, L = Math.max(1, st.level || 1);
      const f = (st.levelClues && st.levelClues[L]) || 0, t = (st.levelTotals && st.levelTotals[L]) || 0;
      const grd = g.createLinearGradient(0, 0, 0, H);
      grd.addColorStop(0, awake ? '#17171b' : '#050506'); grd.addColorStop(1, awake ? '#0b0b0d' : '#020203');
      g.fillStyle = grd; g.fillRect(0, 0, W, H);
      g.textBaseline = 'middle';
      if (!awake) {
        g.fillStyle = '#d8d2ca'; g.textAlign = 'center';
        g.font = `300 ${W * 0.26}px Arial`; g.fillText(hhmm(), W / 2, H * 0.3);
        g.fillStyle = '#8d8882'; g.font = `600 ${W * 0.06}px Arial`; g.fillText('Olha para o ecrã para ver as pistas', W / 2, H * 0.4);
        if (t) { g.fillStyle = RED; g.font = `700 ${W * 0.09}px Arial`; g.fillText('Pistas ' + f + ' / ' + t, W / 2, H * 0.88); }
        return;
      }
      // barra de estado
      g.fillStyle = INK; g.textAlign = 'left'; g.font = `700 ${W * 0.055}px Arial`; g.fillText(hhmm(), W * 0.07, H * 0.03);
      g.fillStyle = '#8d8882'; g.textAlign = 'right'; g.fillText('●●●  ▮', W * 0.93, H * 0.03);
      // cabeçalho: nível e contagem
      const S = DR.story.levels[L], parts = S ? S.title.split(' · ') : ['', ''];
      g.textAlign = 'left'; g.fillStyle = RED; g.font = `700 ${W * 0.05}px Arial`; g.fillText((parts[0] || '').toUpperCase(), W * 0.07, H * 0.075);
      g.fillStyle = INK; g.font = `700 ${W * 0.085}px Georgia`; g.fillText(parts[1] || '', W * 0.07, H * 0.115);
      g.textAlign = 'right'; g.fillStyle = RED; g.font = `700 ${W * 0.075}px Arial`; g.fillText(f + ' / ' + t, W * 0.93, H * 0.115);
      g.fillStyle = 'rgba(255,255,255,0.12)'; g.fillRect(W * 0.07, H * 0.145, W * 0.86, 2);
      // mosaicos em 2 colunas (sem o mosaico de hora: a hora está na barra de estado)
      const T = tiles().filter((d) => d.t !== 'status');
      const cols = 2, gap = W * 0.05, top = H * 0.165, size = Math.min((W - gap * (cols + 1)) / cols, (H - top - gap * 2) / Math.ceil(T.length / cols) - gap);
      const x0 = (W - (cols * size + (cols - 1) * gap)) / 2;
      T.forEach((d, i) => drawTile(g, d, x0 + (i % cols) * (size + gap), top + Math.floor(i / cols) * (size + gap), size));
      // botão "home" desenhado
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.beginPath(); g.roundRect(W * 0.38, H - H * 0.02 - 6, W * 0.24, 6, 3); g.fill();
    },
    held() { const e = document.getElementById('phone'); return e && e.components['hand-phone']; },
    isOpen() { const h = this.held(); return !!(h && h.open); },
    toggle() { const h = this.held(); if (h && DR.state.phase === 'playing') h.toggle(); },
    init() { DR.bus.on('book', () => this.toggle()); },
  };
})();
