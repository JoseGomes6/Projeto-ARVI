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
    //  - as pistas encontradas e a contagem estão no ecrã do telemóvel da mão esquerda
    //  - "sub": legendas da narrativa, num ponto do espaço à tua frente
    //  - "pc": nome da ação, por cima do objeto que apontas
    this.float = mk(0.9, 0.9 * 300 / 1024, 1024, 300, 10000);
    this.wrist = mk(0.34, 0.34 * 300 / 1024, 1024, 300, 10000);
    this.sub = mk(0.9, 0.9 * 292 / 1024, 1024, 292, 10002);
    this.pcn = mk(0.42, 0.047, 640, 72, 10001);
    this.canvas = this.float.canvas; this.tex = this.float.tex; this.mesh = this.float.mesh;
    this.pc = this.pcn.canvas; this.ptex = this.pcn.tex; this.pm = this.pcn.mesh;
    const root = this.el.sceneEl.object3D;
    root.add(this.float.mesh, this.sub.mesh, this.pcn.mesh);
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

  tick(t) { try { this._tick(t); } catch (e) { DR.reportError('vr-hud', e); } },
  _tick(t) {
    const sc = this.el.sceneEl;
    const xr = sc.is('vr-mode') || sc.is('ar-mode');
    let dom = false;
    if (xr && sc.renderer.xr.getSession()) dom = !!sc.renderer.xr.getSession().domOverlayState;
    const ph = DR.state.phase, on = xr && !dom && !DR.state.modal;
    const big = on && (ph === 'ended' || ph === 'placing');
    if (this.float.mesh.visible !== big) { this.float.mesh.visible = big; if (big) { this.draw(); this.place(this.float.mesh, 1.1, -0.1, 1); } }
    if (big) this.follow(this.float.mesh, 1.1, -0.1);


    // legendas da narrativa, no espaço
    const showSub = on && ph !== 'placing' && !!this.subtitle;
    if (showSub && performance.now() > this.subUntil) { this.subtitle = ''; this.draw(); }
    this.sub.mesh.visible = on && ph !== 'placing' && !!this.subtitle;
    if (this.sub.mesh.visible) { if (this.snapSub) { this.place(this.sub.mesh, 1.4, -0.32, 1); this.snapSub = false; } else this.follow(this.sub.mesh, 1.4, -0.32); }

    // nome da ação, por cima do objeto apontado
    const hov = sc.systems['dr-interaction'].hover;
    this.pm.visible = on && !!this.label && !!hov && ph !== 'placing';
    if (this.pm.visible) {
      hov.object3D.getWorldPosition(this.v); this.v.y += 0.28;
      this.pm.position.copy(this.v); this.pm.lookAt(sc.camera.getWorldPosition(this.h));
    }
  },

  drawSub() {
    const g = this.sub.canvas.getContext('2d'), W = 1024, H = 292;
    g.clearRect(0, 0, W, H);
    if (this.subtitle) {
      g.font = 'italic 38px Georgia';
      g.textBaseline = 'alphabetic'; g.textAlign = 'center';
      g.fillStyle = '#e6dcd2'; g.font = 'italic 38px Georgia';
      // até 3 linhas, centradas; o fundo só ocupa as linhas que existem
      const words = this.subtitle.split(' '), lines = []; let line = '';
      words.forEach((w) => { const t = line ? line + ' ' + w : w; if (g.measureText(t).width > W - 80 && line) { lines.push(line); line = w; } else line = t; });
      lines.push(line);
      const show = lines.slice(0, 5);
      const bh = 40 + show.length * 48, top = (H - bh) / 2;
      g.fillStyle = 'rgba(6,6,8,0.78)'; g.beginPath(); g.roundRect(2, top, W - 4, bh, 22); g.fill();
      g.fillStyle = '#e6dcd2';
      show.forEach((l, i) => g.fillText(l, W / 2, top + 56 + i * 48));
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
      const door = !st.scanning && d.min === 1;
      const title = st.scanning ? 'A ler a sala' : door ? 'Marca a porta' : 'Marca a sala';
      const say = st.scanning ? 'Olha devagar para as paredes, as mesas e o chão.'
        : door ? 'Aponta o comando à porta da sala e carrega no gatilho.'
          : 'Aponta a paredes, mesas e chão e carrega no gatilho.';
      const count = st.scanning ? d.count + ' superfícies' : d.count + ' / ' + d.min;
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#e6dcd2'; g.font = '700 52px Arial'; g.textAlign = 'left'; g.fillText(title, 36, 74);
      g.fillStyle = '#b3121a'; g.font = '700 40px Arial'; g.textAlign = 'right'; g.fillText(count, W - 36, 72);
      g.fillStyle = '#d2cdc6'; g.font = '34px Arial'; g.textAlign = 'left';
      wrap(g, say, 36, 140, W - 72, 40, 2);
      const keys = st.scanning ? [['A', 'Concluir']] : door ? [['GATILHO', 'Marcar']] : [['GATILHO', 'Marcar'], ['B', 'Desfazer'], ['A', 'Concluir']];
      let x = 36;
      g.font = '700 26px Arial';
      keys.forEach(([k, t]) => {
        const kw = g.measureText(k).width + 28;
        g.fillStyle = '#b3121a'; g.beginPath(); g.roundRect(x, 222, kw, 46, 10); g.fill();
        g.fillStyle = '#fff'; g.textAlign = 'center'; g.fillText(k, x + kw / 2, 255);
        g.fillStyle = '#d2cdc6'; g.textAlign = 'left'; g.font = '28px Arial'; g.fillText(t, x + kw + 12, 255);
        x += kw + 12 + g.measureText(t).width + 40; g.font = '700 26px Arial';
      });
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
