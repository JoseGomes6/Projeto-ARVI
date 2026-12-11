/* THE DARK ROOM — HUD 3D para headsets (onde não há DOM overlay).
 * Painel preso à cabeça, discreto, com nível, objetivo, pistas, caderno e legenda atual. */
AFRAME.registerComponent('vr-hud', {
  init() {
    const mk = (w, h, cw, ch, order) => {
      const canvas = DR.textures.canvas(cw, ch), tex = DR.textures.texFrom(canvas);
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
      mesh.renderOrder = order; mesh.visible = false;
      return { canvas, tex, mesh };
    };
    // Nada fica preso à cabeça:
    //  - "float": instruções e fim de jogo; flutua no espaço e só se reposiciona devagar quando olhas para longe
    //  - "wrist": estado das pistas, no pulso esquerdo; vê-se quando olhas para a mão
    //  - "sub": legendas da narrativa, num ponto do espaço à tua frente
    //  - "pc": nome da ação, por cima do objeto que apontas
    this.float = mk(0.8, 0.8 * 300 / 1024, 1024, 300, 10000);
    this.wrist = mk(0.34, 0.34 * 300 / 1024, 1024, 300, 10000);
    this.sub = mk(0.8, 0.8 * 170 / 1024, 1024, 170, 10002);
    this.pcn = mk(0.34, 0.038, 640, 72, 10001);
    this.canvas = this.float.canvas; this.tex = this.float.tex; this.mesh = this.float.mesh;
    this.pc = this.pcn.canvas; this.ptex = this.pcn.tex; this.pm = this.pcn.mesh;
    const root = this.el.sceneEl.object3D;
    root.add(this.float.mesh, this.sub.mesh, this.pcn.mesh);
    this.wrist.mesh.position.set(0, 0.17, 0.0); this.wrist.mesh.rotation.x = -0.9;
    this.hand = document.getElementById('handL');
    this.hand.object3D.add(this.wrist.mesh);
    this.label = null; this.placing = null;
    this.subtitle = ''; this.subUntil = 0; this.snapSub = false; this.snapFloat = true;
    this.fade = 0;
    this.v = new THREE.Vector3(); this.w = new THREE.Vector3(); this.h = new THREE.Vector3(); this.f = new THREE.Vector3();
    DR.bus.on('hover', (l) => { this.label = l; this.drawPrompt(); });
    DR.bus.on('placing-changed', (d) => { this.placing = d; this.draw(); });
    DR.bus.on('hud-changed', () => this.draw());
    DR.bus.on('subtitle', (t) => { this.subtitle = t; this.subUntil = performance.now() + Math.max(4500, t.length * 70); this.snapSub = true; this.draw(); });
  },

  /** Põe o painel à frente da cabeça (na direção para onde olhas, na horizontal). */
  place(mesh, dist, dy, lerp) {
    const cam = this.el.sceneEl.camera;
    cam.getWorldPosition(this.h); cam.getWorldDirection(this.f); this.f.y = 0;
    if (this.f.lengthSq() < 0.01) this.f.set(0, 0, -1);
    this.f.normalize();
    this.v.copy(this.h).addScaledVector(this.f, dist); this.v.y = this.h.y + dy;
    if (lerp >= 1) mesh.position.copy(this.v); else mesh.position.lerp(this.v, lerp);
    mesh.lookAt(this.h);
  },

  /** Só se move se o painel já está fora do campo de visão (≈40°) */
  follow(mesh, dist, dy) {
    const cam = this.el.sceneEl.camera;
    cam.getWorldPosition(this.h); cam.getWorldDirection(this.f);
    this.w.copy(mesh.position).sub(this.h).normalize();
    if (this.f.dot(this.w) < 0.77) this.place(mesh, dist, dy, 0.06); else mesh.lookAt(this.h);
  },

  tick(t) {
    const sc = this.el.sceneEl;
    const xr = sc.is('vr-mode') || sc.is('ar-mode');
    let dom = false;
    if (xr && sc.renderer.xr.getSession()) dom = !!sc.renderer.xr.getSession().domOverlayState;
    const ph = DR.state.phase, on = xr && !dom && !DR.state.modal;
    const big = on && (ph === 'ended' || ph === 'placing');
    if (this.float.mesh.visible !== big) { this.float.mesh.visible = big; if (big) { this.draw(); this.place(this.float.mesh, 1.1, -0.1, 1); } }
    if (big) this.follow(this.float.mesh, 1.1, -0.1);

    // pulso: aparece quando olhas para a mão esquerda e o livro está fechado
    let wantWrist = 0;
    if (on && ph === 'playing' && !DR.book.isOpen()) {
      const cam = sc.camera; cam.getWorldPosition(this.h); cam.getWorldDirection(this.f);
      this.hand.object3D.getWorldPosition(this.w); this.w.sub(this.h).normalize();
      if (this.f.dot(this.w) > 0.86) wantWrist = 1;
    }
    this.fade += (wantWrist - this.fade) * 0.2;
    this.wrist.mesh.visible = this.fade > 0.03;
    this.wrist.mesh.material.opacity = this.fade;

    // legendas da narrativa, no espaço
    const showSub = on && ph !== 'placing' && !!this.subtitle;
    if (showSub && performance.now() > this.subUntil) { this.subtitle = ''; this.draw(); }
    this.sub.mesh.visible = on && ph !== 'placing' && !!this.subtitle;
    if (this.sub.mesh.visible) { if (this.snapSub) { this.place(this.sub.mesh, 1.2, -0.2, 1); this.snapSub = false; } else this.follow(this.sub.mesh, 1.2, -0.2); }

    // nome da ação, por cima do objeto apontado
    const hov = sc.systems['dr-interaction'].hover;
    this.pm.visible = on && !!this.label && !!hov && ph !== 'placing';
    if (this.pm.visible) {
      hov.object3D.getWorldPosition(this.v); this.v.y += 0.28;
      this.pm.position.copy(this.v); this.pm.lookAt(sc.camera.getWorldPosition(this.h));
    }
  },

  drawSub() {
    const g = this.sub.canvas.getContext('2d'), W = 1024, H = 170;
    g.clearRect(0, 0, W, H);
    if (this.subtitle) {
      panel(g, 0, 0, W, H);
      g.textBaseline = 'alphabetic'; g.textAlign = 'left';
      g.fillStyle = '#e6dcd2'; g.font = 'italic 30px Georgia';
      wrap(g, this.subtitle, 32, 62, W - 64, 40, 3);
    }
    this.sub.tex.needsUpdate = true;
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
    this.drawSub();
    const st = DR.state, playing = st.phase === 'playing';
    const tgt = playing ? this.wrist : this.float;
    const g = tgt.canvas.getContext('2d'), W = 1024, H = 300;
    g.clearRect(0, 0, W, H);
    panel(g, 0, 0, W, H);
    this.tex = tgt.tex;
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
    g.fillStyle = '#e6dcd2'; g.font = '30px Arial';
    wrap(g, m.objective, 32, 164, W - 64, 38, 3);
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
