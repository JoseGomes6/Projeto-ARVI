/* THE DARK ROOM — relógio no pulso esquerdo (substitui o livro de notas).
 * O modelo (correia, caixa e mostrador) está declarado em HTML (#watch). Este componente:
 *  - nos óculos, prende o relógio ao comando esquerdo e mostra os mosaicos com as pistas encontradas quando o
 *    jogador OLHA para o pulso (gesto natural, sem botão); desviar o olhar esconde-os;
 *  - no computador, o relógio está em baixo à esquerda da vista e a tecla N mostra/esconde os mosaicos;
 *  - redesenha o mostrador e os mosaicos quando se encontra uma pista ou se muda de nível. */
AFRAME.registerComponent('wrist-watch', {
  init() { try { this._init(); } catch (e) { DR.reportError('wrist-watch', e); } },
  _init() {
    this.open = false;
    this.vr = false;
    this.k = 0;                                              // 0 escondido → 1 aberto (animação)
    this.model = this.el.querySelector('#watch-model');
    this.faceCanvas = document.getElementById('watch-face-canvas');
    this.faceEl = this.el.querySelector('#watch-face');
    // painel de mosaicos (plano com canvas transparente)
    this.canvas = document.createElement('canvas');
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, toneMapped: false }));
    this.panel.renderOrder = 10005; this.panel.visible = false;
    this.el.object3D.add(this.panel);
    this.redraw();
    this.setPose();
    const re = () => setTimeout(() => this.redraw(), 0);
    DR.bus.on('clue-found', re); DR.bus.on('level-started', re);
    this.faceTimer = setInterval(() => this.drawFace(), 15000);

    const hand = document.getElementById('handL');
    if (hand) {
      hand.addEventListener('controllerconnected', () => this.attachToHand());
      hand.addEventListener('controllerdisconnected', () => {
        const head = document.getElementById('head'); if (head) head.object3D.add(this.el.object3D);
        this.vr = false; this.setPose();
        const m = hand.getObject3D('mesh'); if (m) m.visible = true;
      });
    }
    this.el.sceneEl.addEventListener('enter-vr', () => setTimeout(() => this.attachToHand(), 300));
  },

  attachToHand() {
    const hand = document.getElementById('handL');
    if (!hand || !hand.object3D) return;
    hand.object3D.add(this.el.object3D);
    this.vr = true; this.setPose();
  },

  /** Poses: no comando (relógio no pulso, mosaicos a flutuar por cima) ou na vista (computador). */
  setPose() {
    const o = this.el.object3D, m = this.model.object3D, p = this.panel;
    if (this.vr) {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0);
      m.position.set(0, 0, 0.08); m.rotation.set(THREE.MathUtils.degToRad(25), 0, 0); m.scale.setScalar(1);   // mostrador para cima, inclinado para o jogador
      this.panelPos = new THREE.Vector3(0, 0.1, 0.055); this.panelRot = new THREE.Euler(THREE.MathUtils.degToRad(-30), 0, 0);
      this.panelW = 0.2;
    } else {
      o.position.set(0, 0, 0); o.rotation.set(0, 0, 0);
      m.position.set(-0.19, -0.2, -0.4); m.rotation.set(THREE.MathUtils.degToRad(62), THREE.MathUtils.degToRad(18), THREE.MathUtils.degToRad(-12)); m.scale.setScalar(1.5);
      this.panelPos = new THREE.Vector3(-0.02, -0.02, -0.4); this.panelRot = new THREE.Euler(0, 0, 0);
      this.panelW = 0.24;
    }
    p.position.copy(this.panelPos); p.rotation.copy(this.panelRot);
  },

  drawFace() {
    if (!this.faceCanvas) return;
    DR.book.drawFace(this.faceCanvas);
    const mesh = this.faceEl && this.faceEl.getObject3D('mesh');
    if (mesh && mesh.material.map) mesh.material.map.needsUpdate = true;
  },

  redraw() {
    const sz = DR.book.draw(this.canvas);
    this.tex.needsUpdate = true;
    this.aspect = sz.h / sz.w;
    this.drawFace();
  },

  toggle() {
    this.open = !this.open;
    if (this.open) this.redraw();
    DR.audio.click();
  },

  tick(t, dtMs) { try { this._tick(t, dtMs); } catch (e) { DR.reportError('wrist-watch', e); } },
  _tick(t, dtMs) {
    const sc = this.el.sceneEl, xr = sc.is('vr-mode') || sc.is('ar-mode');
    if (xr && !this.vr) this.attachToHand();
    if (xr && this.vr) {
      // abre ao olhar para o pulso esquerdo (perto e quase no centro da vista); fecha ao desviar o olhar
      if (DR.state.phase !== 'playing' || DR.state.modal) { if (this.open) this.open = false; }
      else {
        if (!this.wp) { this.wp = new THREE.Vector3(); this.cp = new THREE.Vector3(); this.cd = new THREE.Vector3(); this.lookT = 0; this.awayT = 0; }
        this.model.object3D.getWorldPosition(this.wp);
        sc.camera.getWorldPosition(this.cp); sc.camera.getWorldDirection(this.cd);
        this.wp.sub(this.cp);
        const d = this.wp.length(), cos = d > 0.01 ? this.wp.divideScalar(d).dot(this.cd) : 1;
        const looking = d < 0.85 && cos > (this.open ? 0.76 : 0.94);
        const dt = Math.min(dtMs, 100) / 1000;
        if (looking) { this.lookT += dt; this.awayT = 0; } else { this.awayT += dt; this.lookT = 0; }
        if (!this.open && this.lookT > 0.3) this.toggle();
        else if (this.open && this.awayT > 0.6) this.toggle();
      }
    } else if (DR.state.phase !== 'playing' && this.open) this.open = false;
    // animação: os mosaicos crescem a partir do relógio
    const target = this.open ? 1 : 0;
    this.k += (target - this.k) * Math.min(1, (dtMs / 1000) * 12);
    const p = this.panel;
    p.visible = this.k > 0.02;
    if (p.visible) {
      const s = 0.6 + 0.4 * this.k, w = this.panelW * s;
      p.scale.set(w, w * (this.aspect || 0.66), 1);
      p.material.opacity = this.k;
      const mp = this.model.object3D.position;
      p.position.copy(mp).lerp(this.panelPos, this.k);
    }
  },

  remove() { clearInterval(this.faceTimer); },
});
