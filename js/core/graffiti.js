/* THE DARK ROOM — paredes escritas.
 *  - sign(n): as instruções do nível, escritas a giz na parede ao lado da porta (lêem-se às escuras: giz que brilha);
 *  - tag(i): graffiti assustadores (frases a sangue seco ou carvão, mãos, riscos de contagem, olho), que só aparecem
 *    quando a lanterna lhes toca. Tudo desenhado em canvas, sem imagens externas. */
(function () {
  const DR = window.DR, U = DR.util;
  const FONT = '"Special Elite", "Courier New", monospace';
  const BLOOD = 'rgba(112,10,16,0.92)', SOOT = 'rgba(18,16,16,0.88)', CHALK = 'rgba(226,220,208,0.92)';

  const PHRASES = [
    'NÃO OLHES PARA TRÁS', 'ELE AINDA ESTÁ AQUI', 'SUJEITO 17', 'A LUZ MENTE', 'SAI',
    'JÁ ESTIVESTE AQUI', 'NÃO CONFIES NA PORTA', 'ESTÁS A SER OBSERVADO', 'LEMBRA-TE', 'QUEM TE TROUXE?',
  ];

  function canvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  /** Texto escrito à mão: letras com tamanho e inclinação irregulares e, se for tinta, a escorrer. */
  function scrawl(g, text, x, y, size, color, drip) {
    g.save(); g.font = `${size}px ${FONT}`; g.textBaseline = 'alphabetic'; g.fillStyle = color; g.strokeStyle = color;
    let cx = x;
    for (const ch of text) {
      const w = g.measureText(ch).width;
      g.save(); g.translate(cx, y + U.rand(-size * 0.06, size * 0.06)); g.rotate(U.rand(-0.09, 0.09));
      g.font = `${Math.round(size * U.rand(0.9, 1.12))}px ${FONT}`;
      g.fillText(ch, 0, 0); g.lineWidth = size * 0.03; g.strokeText(ch, 0, 0);
      g.restore();
      if (drip && ch !== ' ' && Math.random() < 0.45) {                          // pingos a escorrer
        const dx = cx + U.rand(0.2, 0.8) * w, len = U.rand(size * 0.2, size * 1.3);
        g.fillRect(dx, y - size * 0.05, U.rand(2, 5), len);
        g.beginPath(); g.arc(dx + 2, y + len, U.rand(3, 6), 0, Math.PI * 2); g.fill();
      }
      cx += w * U.rand(0.95, 1.1);
    }
    g.restore();
    return cx - x;
  }

  function handprint(g, cx, cy, s, color, rot) {
    g.save(); g.translate(cx, cy); g.rotate(rot); g.fillStyle = color;
    g.beginPath(); g.ellipse(0, 0, s * 0.42, s * 0.5, 0, 0, Math.PI * 2); g.fill();                         // palma
    [[-0.34, -0.78, 0.13, 0.42], [-0.12, -0.95, 0.13, 0.5], [0.1, -0.93, 0.13, 0.48], [0.3, -0.75, 0.12, 0.38], [0.5, -0.12, 0.12, 0.34]]
      .forEach(([x, y, w, h], i) => { g.save(); g.translate(x * s, y * s); g.rotate(i === 4 ? -0.9 : (i - 1.5) * 0.12); g.beginPath(); g.roundRect(-w * s / 2, -h * s / 2, w * s, h * s, w * s / 2); g.fill(); g.restore(); });
    for (let i = 0; i < 4; i++) { const x = U.rand(-0.3, 0.3) * s; g.fillRect(x, s * 0.3, U.rand(2, 4), U.rand(s * 0.3, s * 0.9)); }  // escorre
    g.restore();
  }

  DR.graffiti = {
    COUNT: PHRASES.length + 3,

    /** Graffiti número i (ordem baralhada pelo chamador). Devolve { canvas, w } (largura em metros). */
    tag(i) {
      const kind = i % (PHRASES.length + 3);
      if (kind < PHRASES.length) {
        const text = PHRASES[kind], ink = Math.random() < 0.6 ? BLOOD : SOOT;
        const size = text.length > 14 ? 96 : 140;
        const c = canvas(1024, 320), g = c.getContext('2d');
        g.font = `${size}px ${FONT}`;
        const tw = Math.min(980, g.measureText(text).width * 1.05);
        scrawl(g, text, (1024 - tw) / 2, 180, size, ink, ink === BLOOD);
        return { canvas: c, w: text.length > 14 ? 1.3 : 1.0 };
      }
      if (kind === PHRASES.length) {                                     // mãos
        const c = canvas(512, 512), g = c.getContext('2d');
        handprint(g, 190, 260, 150, BLOOD, -0.25); handprint(g, 340, 230, 140, 'rgba(90,8,12,0.75)', 0.3);
        return { canvas: c, w: 0.6 };
      }
      if (kind === PHRASES.length + 1) {                                 // riscos de contagem (dias)
        const c = canvas(768, 320), g = c.getContext('2d');
        g.strokeStyle = SOOT; g.lineCap = 'round';
        for (let b = 0; b < 6; b++) {
          const x0 = 40 + b * 118;
          for (let k = 0; k < 4; k++) { g.lineWidth = U.rand(7, 11); g.beginPath(); g.moveTo(x0 + k * 22, 70 + U.rand(-8, 8)); g.lineTo(x0 + k * 22 + U.rand(-6, 6), 250 + U.rand(-8, 8)); g.stroke(); }
          g.lineWidth = 9; g.beginPath(); g.moveTo(x0 - 12, 220); g.lineTo(x0 + 82, 100); g.stroke();
        }
        return { canvas: c, w: 1.0 };
      }
      const c = canvas(512, 512), g = c.getContext('2d');                // olho riscado com escrita por baixo
      DR.textures.drawSymbol(g, 'eye', 256, 210, 150, 14, BLOOD);
      scrawl(g, 'VÊ-TE', 120, 440, 90, SOOT, false);
      return { canvas: c, w: 0.7 };
    },

    /** Instruções do nível n, a giz. */
    sign(n) {
      const S = DR.story.levels[n], c = canvas(1024, 820), g = c.getContext('2d');
      const parts = S.title.split(' · ');
      scrawl(g, (parts[0] || '').toUpperCase() + ' — ' + (parts[1] || '').toUpperCase(), 40, 100, 66, 'rgba(190,24,30,0.95)', true);
      g.fillStyle = CHALK; g.font = `42px ${FONT}`;
      let y = 200;
      S.howto.forEach((line) => {
        const words = ('→ ' + line).split(' '); let row = '';
        words.forEach((w) => { const t = row ? row + ' ' + w : w; if (g.measureText(t).width > 930 && row) { g.fillText(row, 50 + U.rand(-4, 4), y); y += 50; row = '  ' + w; } else row = t; });
        g.fillText(row, 50 + U.rand(-4, 4), y); y += 64;
      });
      return c;
    },

    /** Garante a letra de máquina de escrever antes de desenhar (se falhar, desenha com a de reserva). */
    ready() { try { return document.fonts.load(`40px ${FONT}`).catch(() => null); } catch (e) { return Promise.resolve(); } },
  };
})();
