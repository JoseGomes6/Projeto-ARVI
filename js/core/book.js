/* THE DARK ROOM — o livro de notas do jogador.
 * As pistas encontradas já não ficam à vista no ecrã: escrevem-se sozinhas neste livro, que o jogador
 * abre quando quer (tecla N, botão "Livro", ou no Quest o botão Y / menu). O livro só mostra o que foi
 * encontrado, pela ordem em que foi encontrado: juntar as peças continua a ser trabalho do jogador.
 * O livro é um objeto 3D na mão esquerda (js/components/book-hand.js); este módulo guarda as notas e desenha as páginas. */
(function () {
  const DR = window.DR;
  const W = 640, H = 800;
  const INK = '#e6dcd2', DIM = '#8d8882', RED = '#b3121a';
  

  /** Uma página por nível já alcançado + o diário no fim. */
  function pages() {
    const out = [];
    const top = Math.max(1, Math.min(DR.state.level || 1, DR.config.maxLevel));
    for (let L = 1; L <= top; L++) out.push({ type: 'level', level: L });
    out.push({ type: 'diary' });
    return out;
  }

  function wrapText(g, text, x, y, maxW, lh, maxLines) {
    const words = text.split(' '); let line = '', n = 0;
    for (const w of words) {
      const t = line ? line + ' ' + w : w;
      if (g.measureText(t).width > maxW && line) { g.fillText(line, x, y + n * lh); line = w; if (++n >= maxLines) return n; }
      else line = t;
    }
    g.fillText(line, x, y + n * lh);
    return n + 1;
  }

  const img = (key) => DR.textures.glyph(key).canvas;

  /** Desenha uma nota numa célula (x, y, w, h) — já em coordenadas da página (640×800). */
  function drawNote(g, n, x, y, w, h) {
    g.save();
    g.strokeStyle = 'rgba(230,220,210,0.12)'; g.lineWidth = 1;
    g.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
    g.textBaseline = 'middle';
    const cy = y + h / 2;
    if (n.kind === 'digit') {
      g.fillStyle = INK; g.font = '700 54px "Courier New", monospace'; g.textAlign = 'center';
      g.fillText(String(n.value), x + 40, cy - 2);
      g.fillStyle = RED;                                                     // traços riscados por baixo do número
      for (let i = 0; i < n.dots; i++) g.fillRect(x + 90 + i * 16, cy - 20, 5, 40);
      g.fillStyle = DIM; g.font = 'italic 16px Georgia, serif'; g.textAlign = 'left';
      g.fillText('número', x + 90, y + h - 14);
    } else if (n.kind === 'fragment') {
      g.drawImage(img('frag:' + n.sym + ':' + n.dots), x + 8, y + 8, h - 16, h - 16);
      g.fillStyle = DIM; g.font = 'italic 16px Georgia, serif'; g.textAlign = 'left';
      g.fillText('fragmento', x + h, cy);
    } else if (n.kind === 'symbol') {
      g.drawImage(img('sym:' + n.sym), x + 8, y + 8, h - 16, h - 16);
      g.fillStyle = DIM; g.font = 'italic 16px Georgia, serif'; g.textAlign = 'left';
      g.fillText(DR.textures.SYMBOL_NAMES[n.sym] || '', x + h, cy);
    } else if (n.kind === 'relation') {
      const s = h - 28;
      g.drawImage(img('sym:' + n.a), x + 10, y + 14, s, s);
      g.fillStyle = RED; g.font = '700 30px Georgia, serif'; g.textAlign = 'center';
      g.fillText('→', x + w / 2, cy);
      g.drawImage(img('sym:' + n.b), x + w - 10 - s, y + 14, s, s);
    }
    g.restore();
  }

  DR.book = {
    pages,
    latest() { return Math.max(0, pages().length - 2); },

    /** Desenha a página i num canvas de tamanho (w, h), com o desenho pensado para 640×800. */
    draw(g, w, h, i) {
      const P = pages(), idx = Math.max(0, Math.min(i, P.length - 1)), pg = P[idx], st = DR.state;
      g.save();
      g.setTransform(w / W, 0, 0, h / H, 0, 0);
      // papel escuro com lombada
      g.fillStyle = '#16140f'; g.fillRect(0, 0, W, H);
      g.fillStyle = '#241812'; g.fillRect(0, 0, 44, H);
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(44, 0, 6, H);
      g.strokeStyle = 'rgba(230,220,210,0.10)'; g.lineWidth = 1;
      for (let y = 190; y < H - 70; y += 38) { g.beginPath(); g.moveTo(66, y); g.lineTo(W - 28, y); g.stroke(); }

      g.textAlign = 'left'; g.textBaseline = 'alphabetic';
      if (pg.type === 'level') {
        const S = DR.story.levels[pg.level];
        g.fillStyle = INK; g.font = '34px "Special Elite", "Courier New", monospace';
        g.fillText(S.title.split(' · ')[1] || S.title, 70, 78);
        g.fillStyle = RED; g.font = '16px "Courier New", monospace';
        g.fillText(S.title.split(' · ')[0].toUpperCase(), 70, 44);
        g.fillStyle = DIM; g.font = 'italic 18px Georgia, serif';
        wrapText(g, S.objective, 70, 112, W - 110, 24, 2);
        const notes = st.notes.filter((n) => n.level === pg.level);
        if (!notes.length) {
          g.fillStyle = DIM; g.font = 'italic 22px Georgia, serif';
          g.fillText('Ainda não escreveste nada.', 70, 230);
        } else {
          const cols = 2, cw = (W - 70 - 28 - 14) / cols, ch = 104;
          notes.forEach((n, k) => drawNote(g, n, 70 + (k % cols) * (cw + 14), 170 + Math.floor(k / cols) * (ch + 10), cw, ch));
        }
      } else {
        g.fillStyle = INK; g.font = '34px "Special Elite", "Courier New", monospace';
        g.fillText('Diário', 70, 78);
        g.fillStyle = RED; g.font = '16px "Courier New", monospace';
        g.fillText('O QUE ME LEMBRO', 70, 44);
        const lines = st.journal.slice(-9);
        g.font = 'italic 20px Georgia, serif';
        let y = 140;
        if (!lines.length) { g.fillStyle = DIM; g.fillText('Nada ainda.', 70, y); }
        lines.forEach((l) => { g.fillStyle = INK; y += 28 * wrapText(g, '– ' + l, 70, y, W - 110, 26, 3) + 8; });
      }
      g.fillStyle = DIM; g.font = '15px "Courier New", monospace'; g.textAlign = 'center';
      g.fillText((idx + 1) + ' / ' + P.length, W / 2 + 20, H - 22);
      g.restore();
    },

    /* ---- o livro físico (na mão) é o componente book-hand ---- */
    held() { const e = document.getElementById('book-hand'); return e && e.components['book-hand']; },
    isOpen() { const h = this.held(); return !!(h && h.open); },
    toggle() { const h = this.held(); if (h && DR.state.phase === 'playing') h.toggle(); },
    init() {
      DR.bus.on('book', () => this.toggle());
    },
  };
})();
