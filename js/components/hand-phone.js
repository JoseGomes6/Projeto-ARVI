/* THE DARK ROOM — telemóvel na mão esquerda (guarda as pistas encontradas).
 * O modelo (corpo, ecrã, câmaras) está declarado em HTML (#phone). Este componente:
 *  - nos óculos, prende o telemóvel ao comando esquerdo; quando o jogador OLHA para ele, o ecrã acorda e mostra
 *    os números/pistas já encontrados (gesto natural, sem botão); desviar o olhar volta a bloquear o ecrã;
 *  - no computador, o telemóvel está em baixo à esquerda e a tecla N levanta-o para a frente da vista;
 *  - redesenha o ecrã quando se encontra uma pista, se muda de nível, ou de minuto a minuto (hora). */
AFRAME.registerComponent('hand-phone', {
  init() { try { this._init(); } catch (e) { DR.reportError('hand-phone', e); } },
  _init() {
    this.open = false;
    this.vr = false;
    this.k = 0;                                              // 0 em repouso → 1 aberto (animação)
    this.model = this.el.querySelector('#phone-model');
    this.canvas = document.getElementById('phone-canvas');
    this.screen = this.el.querySelector('#phone-screen');
    this.redraw();
    this.setPose();
    const re = () => setTimeout(() => this.redraw(), 0);
    DR.bus.on('clue-found', re); DR.bus.on('level-started', re);
    this.timer = setInterval(() => this.redraw(), 20000);

    const hand = document.getElementById('handL');
    if (hand) {
      hand.addEventListener('controllerconnected', () => this.attachToHand());
      hand.addEventListener('controllerdisconnected', () => {
        const head = document.getElementById('head'); if (head) head.object3D.add(this.el.object3D);
        this.vr = false; this.setPose();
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

  /** Poses (posição, rotação em graus, escala): em repouso e aberto, no comando ou na vista do computador. */
  setPose() {
    this.el.object3D.position.set(0, 0, 0); this.el.object3D.rotation.set(0, 0, 0);
    this.poses = this.vr
      // na mão: em pé por cima do comando, com o ecrã virado para o jogador; ao olhar, chega-se um pouco e cresce
      ? { rest: [[0, 0.075, -0.01], [-30, 0, 0], 1], open: [[0, 0.1, 0.02], [-22, 0, 0], 1.25] }
      // computador: em baixo à esquerda; com N sobe para a frente da vista
      : { rest: [[-0.19, -0.2, -0.42], [-18, 22, 8], 1], open: [[-0.07, -0.05, -0.33], [0, 6, 0], 1.25] };
    this.apply(this.k);
  },

  apply(k) {
    const P = this.poses, m = this.model.object3D, L = THREE.MathUtils.lerp, R = THREE.MathUtils.degToRad;
    m.position.set(L(P.rest[0][0], P.open[0][0], k), L(P.rest[0][1], P.open[0][1], k), L(P.rest[0][2], P.open[0][2], k));
    m.rotation.set(R(L(P.rest[1][0], P.open[1][0], k)), R(L(P.rest[1][1], P.open[1][1], k)), R(L(P.rest[1][2], P.open[1][2], k)));
    m.scale.setScalar(L(P.rest[2], P.open[2], k));
  },

  redraw() {
    if (!this.canvas) return;
    DR.book.drawPhone(this.canvas, this.open);
    const mesh = this.screen && this.screen.getObject3D('mesh');
    if (mesh && mesh.material.map) mesh.material.map.needsUpdate = true;
  },

  toggle() {
    this.open = !this.open;
    this.redraw();
    DR.audio.click();
  },

  tick(t, dtMs) { try { this._tick(t, dtMs); } catch (e) { DR.reportError('hand-phone', e); } },
  _tick(t, dtMs) {
    const sc = this.el.sceneEl, xr = sc.is('vr-mode') || sc.is('ar-mode');
    if (xr && !this.vr) this.attachToHand();
    if (xr && this.vr) {
      // acorda ao olhar para o telemóvel (perto e quase no centro da vista); bloqueia ao desviar o olhar
      if (DR.state.phase !== 'playing' || DR.state.modal) { if (this.open) this.toggle(); }
      else {
        if (!this.wp) { this.wp = new THREE.Vector3(); this.cp = new THREE.Vector3(); this.cd = new THREE.Vector3(); this.lookT = 0; this.awayT = 0; }
        this.model.object3D.getWorldPosition(this.wp);
        sc.camera.getWorldPosition(this.cp); sc.camera.getWorldDirection(this.cd);
        this.wp.sub(this.cp);
        const d = this.wp.length(), cos = d > 0.01 ? this.wp.divideScalar(d).dot(this.cd) : 1;
        const looking = d < 0.85 && cos > (this.open ? 0.76 : 0.93);
        const dt = Math.min(dtMs, 100) / 1000;
        if (looking) { this.lookT += dt; this.awayT = 0; } else { this.awayT += dt; this.lookT = 0; }
        if (!this.open && this.lookT > 0.3) this.toggle();
        else if (this.open && this.awayT > 0.6) this.toggle();
      }
    } else if (DR.state.phase !== 'playing' && this.open) this.toggle();
    const target = this.open ? 1 : 0;
    const k = this.k + (target - this.k) * Math.min(1, (dtMs / 1000) * 10);
    if (Math.abs(k - this.k) > 0.0005) { this.k = k; this.apply(k); }
  },

  remove() { clearInterval(this.timer); },
});
