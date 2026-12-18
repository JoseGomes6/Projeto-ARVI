/* THE DARK ROOM — pista escondida.
 * A pista é invisível (opacity 0) e só se revela progressivamente quando o feixe da lanterna
 * incide DIRETAMENTE sobre ela: teste do cone (ângulo + tamanho angular do objeto), alcance,
 * orientação da superfície e oclusão (raycast contra a geometria sólida da sala).
 * Quando a luz sai, volta a desvanecer. Ao completar a revelação dispara "clue-found" (1x). */
/** Textura partilhada do brilho: mancha circular suave. */
let _glimTex = null;
function glimmerTexture() {
  if (_glimTex) return _glimTex;
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,0.9)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.35)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 128, 128);
  _glimTex = new THREE.CanvasTexture(c); _glimTex.colorSpace = THREE.SRGBColorSpace;
  return _glimTex;
}

AFRAME.registerComponent('hidden-clue', {
  schema: {
    id: { default: '' },
    revealTime: { default: 0.8 },   // segundos de luz direta até 100%
    fadeTime: { default: 0.9 },     // segundos até voltar a esconder-se
    range: { default: 11 },
    size: { default: 0.3 },         // diâmetro aproximado (m), para o teste angular
    inner: { default: 0.8 },        // fração do cone considerada "luz direta"
    group: { default: '' },
    reach: { default: 2.5 },        // só se revela com o jogador a menos disto da pista (distância no chão, em metros)
  },

  init() {
    this.r = 0;
    this.found = false;
    this.occTimer = 0;
    this.occluded = false;
    this.heard = false;
    this.wp = new THREE.Vector3();
    this.wq = new THREE.Quaternion();
    this.nrm = new THREE.Vector3();
    this.v = new THREE.Vector3();
    this.ray = new THREE.Raycaster();
    this.mats = [];
    this.collect();
    this.apply(0);
    // brilho ténue: diz ao jogador que há ali qualquer coisa (sem mostrar o quê); apaga-se quando a pista é encontrada
    this.glim = new THREE.Sprite(new THREE.SpriteMaterial({ map: glimmerTexture(), color: 0xffb070, transparent: true, depthWrite: false, opacity: 0 }));
    this.glim.renderOrder = 10001;                       // por cima do véu escuro da RM (as máscaras de profundidade ainda o tapam)
    this.glim.scale.setScalar(this.data.size * 1.8);
    this.glim.visible = false;
    this.el.sceneEl.object3D.add(this.glim);
    this.phase = Math.random() * 6.28;
    this.gn = new THREE.Vector3();
  },

  remove() { if (this.glim && this.glim.parent) this.glim.parent.remove(this.glim); },

  /** O jogador tem de estar perto da pista (distância medida no chão, por isso também vale para o chão e o teto). */
  nearPlayer() {
    if (!this.cp) this.cp = new THREE.Vector3();
    this.el.sceneEl.camera.getWorldPosition(this.cp);
    this.el.object3D.getWorldPosition(this.wp);
    const dx = this.cp.x - this.wp.x, dz = this.cp.z - this.wp.z;
    return dx * dx + dz * dz <= this.data.reach * this.data.reach;
  },

  glimmer(t) {
    const show = !this.found && window.DR && DR.state.phase === 'playing';
    let a = 0;
    if (show) {
      const o = this.el.object3D;
      o.updateWorldMatrix(true, false);
      this.glim.position.setFromMatrixPosition(o.matrixWorld);
      o.getWorldQuaternion(this.wq);
      this.gn.set(0, 0, 1).applyQuaternion(this.wq);
      this.glim.position.addScaledVector(this.gn, 0.03);
      const pulse = 0.5 + 0.5 * Math.sin(t / 700 + this.phase);
      a = (0.07 + 0.09 * pulse) * (1 - this.r);         // discreto: nota-se no escuro, mas não salta à vista
    }
    this.glim.material.opacity = a;
    this.glim.visible = a > 0.01;
  },

  /** Recolhe os materiais que devem desvanecer (marcados com userData.fade). */
  collect() {
    this.mats.length = 0;
    this.el.object3D.traverse((o) => {
      if (o.material && o.material.userData && o.material.userData.fade != null) this.mats.push(o.material);
    });
  },

  apply(r) {
    const vis = r > 0.003;
    this.el.object3D.visible = vis;
    if (!vis) return;
    if (!this.mats.length) this.collect();
    // pequeno "tremeluzir" enquanto a pista ainda está a emergir
    const flick = r < 0.98 ? 1 - 0.35 * (1 - r) * Math.random() : 1;
    const e = r * r * (3 - 2 * r);
    this.mats.forEach((m) => { m.opacity = e * flick * m.userData.fade; });
  },

  tick(t, dtMs) {
    if (window.DR && DR.state.paused) return;          // jogo em pausa (menu do X)
    const dt = Math.min(dtMs, 100) / 1000;
    const beam = this.el.sceneEl.systems.torch.beam;
    let k = 0;
    this.glimmer(t);

    if (window.DR && DR.debugReveal) {
      k = 1;
    } else if (beam.on && this.nearPlayer()) {
      const ar = this.el.sceneEl.is('ar-mode');
      const o = this.el.object3D;
      o.updateWorldMatrix(true, false);
      this.wp.setFromMatrixPosition(o.matrixWorld);
      o.getWorldQuaternion(this.wq);
      this.nrm.set(0, 0, 1).applyQuaternion(this.wq);
      this.v.copy(this.wp).sub(beam.origin);
      const dist = this.v.length();
      if (dist < this.data.range && dist > 0.05) {
        this.v.divideScalar(dist);
        const ang = Math.acos(THREE.MathUtils.clamp(this.v.dot(beam.dir), -1, 1));
        const sizeAng = Math.atan((this.data.size * 0.5) / dist);
        const half = beam.halfAngle;
        const off = ang - sizeAng;                         // distância angular ao centro do feixe
        // a pista vê-se de qualquer lado da superfície (planos reais podem vir com a normal invertida)
        const facing = Math.abs(this.v.dot(this.nrm));
        // RM: o véu escuro já só deixa ver o que está dentro do feixe, por isso a regra é a mesma: tudo o
        // que a luz toca revela-se. RV: só o centro do feixe ("luz direta").
        const inner = ar ? 1.0 : this.data.inner;
        if (off < half * inner && facing > 0.05) {
          // quanto mais central, mais depressa revela
          k = 1 - THREE.MathUtils.smoothstep(off, half * 0.25, half * inner);
          k = Math.max(k, ar ? 0.5 : 0.25) * (1 - THREE.MathUtils.smoothstep(dist, this.data.range * 0.6, this.data.range));
          k *= 0.5 + 0.5 * Math.min(1, facing * 2);
          // oclusão: em RV pela sala virtual; em RM não (as máscaras de profundidade já escondem o que está atrás
          // de paredes e mesas reais, e um plano mal lido não pode impedir a pista de aparecer)
          if (!ar) {
            this.occTimer -= dt;
            if (this.occTimer <= 0) {
              this.occTimer = 0.12;
              const solids = this.el.sceneEl.systems['dr-interaction'].solids;
              this.ray.set(beam.origin, this.v);
              this.ray.far = dist - 0.06;
              this.occluded = solids.length ? this.ray.intersectObjects(solids, false).length > 0 : false;
            }
            if (this.occluded) k = 0;
          }
        }
      }
    }

    const before = this.r;
    if (k > 0) this.r = Math.min(1, this.r + (k * dt) / this.data.revealTime);
    else this.r = Math.max(0, this.r - dt / this.data.fadeTime);
    if (this.r === before && this.r === 0) return;
    this.apply(this.r);

    if (!this.heard && this.r > 0.2) { this.heard = true; DR.audio.reveal(0.2); }
    if (this.r < 0.02) this.heard = false;
    if (!this.found && this.r >= 0.97) this.forceFound();
  },

  /** Marca a pista como encontrada (1x) e avisa o jogo. */
  forceFound() {
    if (this.found) return;
    this.found = true;
    this.el.emit('clue-found', { id: this.data.id });
    DR.bus.emit('clue-found', { el: this.el, id: this.data.id, group: this.data.group });
  },
});

/* DEBUG (botão Y no comando esquerdo, tecla Y no computador): mostra onde estão as pistas que ainda faltam
 * encontrar neste nível. Cada uma tem uma baliza vermelha (vê-se através de tudo) com o nome e a distância.
 * Uma mensagem diz quantas faltam e se alguma está tapada por uma superfície real (malha/planos) ou demasiado longe. */
AFRAME.registerComponent('clue-debug', {
  init() {
    this.on = false;
    this.items = [];
    this.group = new THREE.Group();
    this.el.object3D.add(this.group);
    this.v = new THREE.Vector3(); this.c = new THREE.Vector3();
    this.rc = new THREE.Raycaster();
    DR.bus.on('debug-missing', () => { this.on = !this.on; this.rebuild(true); });
    DR.bus.on('clue-found', () => { if (this.on) setTimeout(() => this.rebuild(false), 0); });
    DR.bus.on('level-started', () => { if (this.on) setTimeout(() => this.rebuild(true), 600); });
  },

  clueName(el) {
    const i = el.clueInfo || {};
    if (i.group === 'digit') return (i.pos + 1) + '.º número';
    if (i.group === 'piece') return 'fragmento ' + (i.idx + 1);
    if (i.group === 'symbol') return 'símbolo ' + ((DR.textures.SYMBOL_NAMES || {})[i.sym] || i.sym);
    if (i.group === 'relation') return 'ligação ' + i.a + ' → ' + i.b;
    return i.id || 'pista';
  },

  label(text) {
    const c = document.createElement('canvas'); c.width = 512; c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = 'rgba(120,0,6,0.85)'; g.beginPath(); g.roundRect(4, 4, 504, 88, 18); g.fill();
    g.fillStyle = '#fff'; g.font = '700 40px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 50, 490);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true }));
    sp.scale.set(0.42, 0.08, 1); sp.renderOrder = 10007;
    return sp;
  },

  rebuild(announce) {
    while (this.group.children.length) this.group.remove(this.group.children[0]);
    this.items = [];
    if (!this.on) { if (announce) DR.ui.toast('Debug das pistas desligado.', 1500); return; }
    const mat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, depthTest: false, transparent: true, opacity: 0.95 });
    const missing = [...document.querySelectorAll('#world > a-entity')].filter((el) => el.clueInfo && el.components['hidden-clue'] && !el.components['hidden-clue'].found);
    const sc = this.el, solids = sc.systems['dr-interaction'].solids;
    sc.camera.getWorldPosition(this.c);
    const report = [];
    missing.forEach((el) => {
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), mat);
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.5, 6), mat);
      const nm = this.clueName(el), lab = this.label(nm);
      ball.renderOrder = stick.renderOrder = 10006;
      this.group.add(ball, stick, lab);
      this.items.push({ el, ball, stick, lab });
      // diagnóstico: distância e se há alguma superfície real entre ti e a pista
      el.object3D.getWorldPosition(this.v);
      const dist = this.v.distanceTo(this.c);
      let blocked = false;
      if (solids.length) {
        const dir = this.v.clone().sub(this.c).normalize();
        this.rc.set(this.c, dir); this.rc.far = Math.max(0.01, dist - 0.08);
        blocked = this.rc.intersectObjects(solids, false).length > 0;
      }
      const kind = el.surface ? el.surface.label || el.surface.kind : '';
      report.push(nm + ' (' + kind + ', ' + dist.toFixed(1) + ' m' + (blocked ? ', TAPADO' : '') + (!el.components['hidden-clue'].nearPlayer() ? ', aproxima-te' : '') + ')');
    });
    this.place();
    if (announce || report.length) DR.ui.toast((missing.length ? 'Faltam ' + missing.length + ': ' + report.join(' · ') : 'Já encontraste todas as pistas deste nível.') + (DR.state.boundsInfo ? ' [' + DR.state.boundsInfo + ']' : ''), 9000);
  },

  place() {
    this.items.forEach((it) => {
      it.el.object3D.getWorldPosition(this.v);
      it.ball.position.copy(this.v);
      it.stick.position.set(this.v.x, this.v.y + 0.28, this.v.z);
      it.lab.position.set(this.v.x, this.v.y + 0.6, this.v.z);
    });
  },

  tick() { if (this.on && this.items.length) this.place(); },
});
