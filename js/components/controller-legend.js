/* THE DARK ROOM — legenda dos comandos do Meta Quest 3, nos cantos inferiores da vista (só nos óculos).
 * Canto inferior esquerdo: botões do comando esquerdo. Canto inferior direito: botões do comando direito.
 * Os ícones (A/B/X/Y, gatilho, grip, stick) são desenhados em canvas ao estilo dos botões do Quest 3.
 * O conteúdo muda com o momento do jogo: a jogar, a marcar/ler a sala, em pausa. */
AFRAME.registerComponent('controller-legend', {
  init() {
    const mk = (side) => {
      const c = document.createElement('canvas'); c.width = 560; c.height = 470;
      const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.25, 0.25 * 470 / 560),
        new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0.9 }));
      m.renderOrder = 10013; m.visible = false;
      // em baixo, nos cantos, ligeiramente virada para o centro da vista
      m.position.set(side * 0.42, -0.3, -0.85); m.rotation.set(0.25, -side * 0.38, 0);
      return { c, t, m };
    };
    this.L = mk(-1); this.R = mk(1);
    this.key = '';
  },

  tick() { try { this._tick(); } catch (e) { DR.reportError('controller-legend', e); } },
  _tick() {
    const sc = this.el.sceneEl, cam = sc.camera;
    if (!cam) return;
    if (this.L.m.parent !== cam) { cam.add(this.L.m); cam.add(this.R.m); }
    const xr = sc.is('vr-mode') || sc.is('ar-mode');
    const session = sc.renderer.xr.getSession && sc.renderer.xr.getSession();
    const dom = !!(session && session.domOverlayState);
    const st = DR.state, show = xr && !dom && (st.phase === 'playing' || st.phase === 'placing');
    this.L.m.visible = this.R.m.visible = show;
    if (!show) return;
    const mode = st.phase === 'placing' ? (st.scanning ? 'scan' : 'mark') : st.paused ? 'pause' : 'play';
    const key = mode + (sc.is('ar-mode') ? 'ar' : 'vr');
    if (key !== this.key) { this.key = key; this.draw(mode, sc.is('ar-mode')); }
  },

  /** Linhas da legenda para cada comando, conforme o momento. */
  rows(mode, ar) {
    if (mode === 'scan') return { left: [['X', 'Concluir a leitura']], right: [['A', 'Concluir a leitura']] };
    if (mode === 'mark') return { left: [['X', 'Concluir']], right: [['trigger', 'Marcar'], ['B', 'Desfazer'], ['A', 'Concluir']] };
    if (mode === 'pause') return { left: [['X', 'Continuar o jogo']], right: [['trigger', 'Escolher'], ['B', 'Continuar o jogo']] };
    const left = [['X', 'Menu (pausa)'], ['Y', 'Ver pistas que faltam'], ['look', 'Olhar: telemóvel']];
    if (!ar) left.push(['stick', 'Andar']);
    const right = [['trigger', 'Usar'], ['grip', 'Lanterna on/off'], ['A', 'Dica'], ['B', 'Fechar']];
    if (!ar) right.push(['stick', 'Rodar']);
    return { left, right };
  },

  draw(mode, ar) {
    const R = this.rows(mode, ar);
    [[this.L, R.left, 'COMANDO ESQUERDO'], [this.R, R.right, 'COMANDO DIREITO']].forEach(([p, rows, title]) => {
      const g = p.c.getContext('2d'), W = p.c.width, H = p.c.height;
      g.clearRect(0, 0, W, H);
      const h = 64 + rows.length * 78;
      g.fillStyle = 'rgba(8,8,10,0.78)'; g.beginPath(); g.roundRect(4, H - h - 4, W - 8, h, 26); g.fill();
      g.fillStyle = '#8d8882'; g.font = '700 26px Arial'; g.textAlign = 'left'; g.textBaseline = 'middle';
      g.fillText(title, 28, H - h + 30);
      rows.forEach(([k, label], i) => {
        const y = H - h + 92 + i * 78;
        icon(g, k, 64, y);
        g.fillStyle = '#ece6de'; g.font = '600 34px Arial'; g.fillText(label, 118, y + 1);
      });
      p.t.needsUpdate = true;
    });
  },
});

/** Ícones dos botões do Meta Quest 3. */
function icon(g, k, x, y) {
  g.save();
  g.lineWidth = 4; g.strokeStyle = '#ece6de'; g.fillStyle = '#2a2a2e';
  if (k === 'A' || k === 'B' || k === 'X' || k === 'Y') {                 // botão redondo com letra
    g.beginPath(); g.arc(x, y, 27, 0, Math.PI * 2); g.fill(); g.stroke();
    g.fillStyle = '#ffffff'; g.font = '700 30px Arial'; g.textAlign = 'center'; g.fillText(k, x, y + 1);
  } else if (k === 'trigger') {                                            // gatilho (indicador): peça curva com seta
    g.beginPath(); g.moveTo(x - 20, y - 24); g.quadraticCurveTo(x + 26, y - 22, x + 20, y + 26); g.lineTo(x + 2, y + 26); g.quadraticCurveTo(x + 4, y - 4, x - 20, y - 6); g.closePath(); g.fill(); g.stroke();
    g.fillStyle = '#d0242c'; g.beginPath(); g.arc(x - 18, y + 18, 7, 0, Math.PI * 2); g.fill();
  } else if (k === 'grip') {                                               // grip (lateral): barra arredondada com riscas
    g.beginPath(); g.roundRect(x - 13, y - 28, 26, 56, 12); g.fill(); g.stroke();
    g.strokeStyle = '#8d8882'; g.lineWidth = 3; [-12, 0, 12].forEach((d) => { g.beginPath(); g.moveTo(x - 6, y + d); g.lineTo(x + 6, y + d); g.stroke(); });
  } else if (k === 'stick') {                                              // stick: anel com setas
    g.beginPath(); g.arc(x, y, 27, 0, Math.PI * 2); g.fill(); g.stroke();
    g.beginPath(); g.arc(x, y, 12, 0, Math.PI * 2); g.fillStyle = '#4a4a50'; g.fill(); g.stroke();
    g.fillStyle = '#ece6de';
    [[0, -1], [0, 1], [-1, 0], [1, 0]].forEach(([dx, dy]) => { g.beginPath(); g.moveTo(x + dx * 24 - dy * 5, y + dy * 24 + dx * 5); g.lineTo(x + dx * 32, y + dy * 32); g.lineTo(x + dx * 24 + dy * 5, y + dy * 24 - dx * 5); g.fill(); });
  } else if (k === 'look') {                                               // olho: gesto de olhar para o telemóvel
    g.beginPath(); g.moveTo(x - 28, y); g.quadraticCurveTo(x, y - 26, x + 28, y); g.quadraticCurveTo(x, y + 26, x - 28, y); g.closePath(); g.fill(); g.stroke();
    g.beginPath(); g.arc(x, y, 9, 0, Math.PI * 2); g.fillStyle = '#ece6de'; g.fill();
  }
  g.restore();
}
