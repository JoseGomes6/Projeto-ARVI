/* THE DARK ROOM — HUD 3D para headsets (onde não há DOM overlay).
 * Painel preso à cabeça, discreto, com nível, objetivo, pistas, caderno e legenda atual. */
AFRAME.registerComponent('vr-hud', {
  init() {
    this.canvas = DR.textures.canvas(1024, 300);
    this.tex = DR.textures.texFrom(this.canvas);
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false, opacity: 0.92 });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.74, 0.74 * 300 / 1024), mat);
    this.mesh.renderOrder = 10000;
    this.mesh.position.set(0, -0.3, -0.85);
    this.el.setObject3D('mesh', this.mesh);
    this.mesh.visible = false;
    // aviso do que estás a apontar ("Gatilho · Rodar o cubo 2")
    this.pc = DR.textures.canvas(640, 72);
    this.ptex = DR.textures.texFrom(this.pc);
    this.pm = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.036), new THREE.MeshBasicMaterial({ map: this.ptex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.pm.renderOrder = 10001; this.pm.position.set(0, -0.06, -0.8); this.pm.visible = false;
    this.el.object3D.add(this.pm);
    this.label = null; this.placing = null;
    DR.bus.on('hover', (l) => { this.label = l; this.drawPrompt(); });
    DR.bus.on('placing-changed', (d) => { this.placing = d; this.draw(); });
    this.subtitle = ''; this.subUntil = 0;
    DR.bus.on('hud-changed', () => this.draw());
    DR.bus.on('subtitle', (t) => { this.subtitle = t; this.subUntil = performance.now() + Math.max(4500, t.length * 70); this.draw(); });
  },

  tick(t) {
    const sc = this.el.sceneEl;
    const xr = sc.is('vr-mode') || sc.is('ar-mode');
    let dom = false;
    if (xr && sc.renderer.xr.getSession()) dom = !!sc.renderer.xr.getSession().domOverlayState;
    const show = xr && !dom && (DR.state.phase === 'playing' || DR.state.phase === 'ended' || DR.state.phase === 'placing') && !DR.state.modal;
    this.pm.visible = show && !!this.label && DR.state.phase !== 'placing';
    if (this.mesh.visible !== show) { this.mesh.visible = show; if (show) this.draw(); }
    if (show && this.subtitle && performance.now() > this.subUntil) { this.subtitle = ''; this.draw(); }
  },

  drawPrompt() {
    const g = this.pc.getContext('2d');
    g.clearRect(0, 0, 640, 72);
    if (!this.label) { this.ptex.needsUpdate = true; return; }
    panel(g, 0, 0, 640, 72);
    g.fillStyle = '#b3121a'; g.fillRect(12, 12, 150, 48);
    g.fillStyle = '#fff'; g.font = '700 26px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText('GATILHO', 87, 37);
    g.fillStyle = '#e6dcd2'; g.font = '600 32px Arial'; g.textAlign = 'left';
    g.fillText(this.label, 180, 38, 440);
    this.ptex.needsUpdate = true;
  },

  draw() {
    const g = this.canvas.getContext('2d'), W = 1024, H = 300, st = DR.state;
    g.clearRect(0, 0, W, H);
    panel(g, 0, 0, W, H);
    if (st.phase === 'placing') {
      const d = this.placing || { count: 0, min: 8, text: '' };
      g.fillStyle = '#e6dcd2'; g.font = '700 40px Arial'; g.textAlign = 'left';
      g.fillText(st.scanning ? 'A ler a sala  ' + d.count + ' superfícies' : 'Marcar o espaço  ' + d.count + ' / ' + d.min, 28, 62);
      g.fillStyle = '#9a958f'; g.font = '24px Arial';
      g.fillStyle = d.status && /aproximado/.test(d.status) ? '#d98a1a' : '#b3121a'; g.font = '600 24px Arial';
      wrap(g, d.status || 'Aponta o comando para paredes e mesas.', 28, 106, W - 56, 28, 2);
      g.fillStyle = '#9a958f'; g.font = '22px Arial';
      wrap(g, st.scanning ? 'Olha devagar para paredes, mesas e chão. A ou X concluem a leitura.' : 'Gatilho marca. B desfaz. A ou X concluem (pode ser com poucos pontos).', 28, 190, W - 56, 28, 2);
      this.tex.needsUpdate = true; return;
    }
    if (st.phase === 'ended') {
      g.fillStyle = '#e6dcd2'; g.font = '700 54px Arial'; g.textAlign = 'center';
      g.fillText(DR.config.maxLevel >= 3 ? 'Escapaste' : 'Nível 1 concluído', W / 2, 90);
      g.font = '28px Arial'; g.fillStyle = '#b3121a';
      g.fillText('Pistas: ' + st.foundTotal() + ' de ' + st.totalClues(), W / 2, 140);
      this.tex.needsUpdate = true; return;
    }
    const m = DR.ui.hudModel();
    if (!m) return;
    const parts = m.title.split(' · ');
    // cabeçalho: nível, nome e contador de pistas
    g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    g.fillStyle = '#b3121a'; g.font = '700 26px Arial'; g.fillText((parts[0] || '').toUpperCase(), 32, 46);
    g.fillStyle = '#e6dcd2'; g.font = '700 38px Georgia'; g.fillText(parts[1] || '', 32, 92);
    // pistas encontradas: um círculo por pista, cheio quando encontrada
    const n = Math.min(m.total, 12), r = 15, gap = 12, w = n * (2 * r) + (n - 1) * gap;
    let x = W - 32 - w + r;
    for (let i = 0; i < n; i++, x += 2 * r + gap) {
      g.beginPath(); g.arc(x, 52, r, 0, Math.PI * 2);
      if (i < m.found) { g.fillStyle = '#b3121a'; g.fill(); g.strokeStyle = '#ff5a5a'; } else g.strokeStyle = 'rgba(230,220,210,0.45)';
      g.lineWidth = 3; g.stroke();
    }
    g.textAlign = 'right'; g.fillStyle = '#9a958f'; g.font = '600 24px Arial';
    g.fillText('Pistas  ' + m.found + ' / ' + m.total, W - 32, 100);
    g.fillStyle = 'rgba(230,220,210,0.18)'; g.fillRect(32, 118, W - 64, 2);
    // objetivo ou, enquanto dura, a legenda da narrativa
    g.textAlign = 'left';
    if (this.subtitle) {
      g.fillStyle = '#e6dcd2'; g.font = 'italic 30px Georgia';
      wrap(g, this.subtitle, 32, 164, W - 64, 38, 3);
    } else {
      g.fillStyle = '#e6dcd2'; g.font = '30px Arial';
      wrap(g, m.objective, 32, 164, W - 64, 38, 2);
      g.fillStyle = '#7d7a76'; g.font = '600 22px Arial';
      g.fillText('A  dica        Y  livro de notas        X  menu', 32, 270);
    }
    this.tex.needsUpdate = true;
  },
});

function wrap(g, text, x, y, maxW, lh, maxLines) {
  const words = text.split(' '); let line = '', n = 0;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > maxW && line) { g.fillText(line, x, y + n * lh); line = w; if (++n >= maxLines) return; }
    else line = test;
  }
  if (n < maxLines) g.fillText(line, x, y + n * lh);
}

function panel(g, x, y, w, h) {
  g.beginPath(); g.roundRect(x + 2, y + 2, w - 4, h - 4, 18);
  g.fillStyle = 'rgba(8,8,10,0.86)'; g.fill();
  g.strokeStyle = 'rgba(179,18,26,0.7)'; g.lineWidth = 3; g.stroke();
}
