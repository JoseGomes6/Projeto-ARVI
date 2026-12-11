/* THE DARK ROOM — o livro de notas na mão esquerda.
 * O modelo (capa de couro, folhas, luva, marcador vermelho) está em HTML (#book-hand) e as poses
 * "fechado" e "aberto" são animações declaradas lá (eventos book-open / book-close).
 * Este componente liga o comportamento: abrir/fechar, virar páginas, desenhar a página atual no canvas
 * e, em VR, passar o livro para o comando esquerdo. */
AFRAME.registerComponent('book-hand', {
  init() {
    this.open = false;
    this.page = 0;
    this.canvas = document.getElementById('book-canvas');
    this.pageEl = this.el.querySelector('#book-page');
    this.cover = this.el.querySelector('#book-cover');
    this.vr = false;
    this.stickArmed = true;

    DR.bus.on('cancel', () => { if (this.open) this.toggle(); });
    DR.bus.on('clue-found', () => { if (this.open) setTimeout(() => this.draw(), 0); });
    DR.bus.on('level-started', () => { if (this.open) this.draw(); });
    window.addEventListener('keydown', (e) => {
      if (!this.open) return;
      if (e.code === 'ArrowLeft') this.turn(-1);
      else if (e.code === 'ArrowRight') this.turn(1);
    });

    // barra de navegação (rato/toque)
    const $ = (id) => document.getElementById(id);
    $('book-prev').addEventListener('click', () => this.turn(-1));
    $('book-next').addEventListener('click', () => this.turn(1));
    $('book-close').addEventListener('click', () => { if (this.open) this.toggle(); });

    this.el.sceneEl.addEventListener('enter-vr', () => setTimeout(() => this.attachToHand(), 300));
    // Em VR o livro passa para o comando esquerdo; o stick esquerdo vira as páginas enquanto estiver aberto.
    const hand = $('handL');
    if (hand) {
      const hideModel = () => { const m = hand.getObject3D('mesh'); if (m && this.vr) m.visible = false; };
      hand.addEventListener('controllerconnected', () => {
        hand.object3D.add(this.el.object3D);
        this.vr = true; this.setPose(false, true);
        hideModel();
      });
      hand.addEventListener('model-loaded', hideModel);
      hand.addEventListener('controllermodelready', hideModel);
      hand.addEventListener('controllerdisconnected', () => {
        const head = $('head'); if (head) head.object3D.add(this.el.object3D);
        this.vr = false; this.setPose(false, true);
        const m = hand.getObject3D('mesh'); if (m) m.visible = true;
      });
      hand.addEventListener('thumbstickmoved', (e) => {
        if (!this.open) return;
        const x = e.detail.x;
        if (Math.abs(x) < 0.35) this.stickArmed = true;
        else if (Math.abs(x) > 0.75 && this.stickArmed) { this.stickArmed = false; this.turn(Math.sign(x)); }
      });
    }
  },

  /** Em VR/AR: apontar a lanterna ao livro abre-o; apontar para outro lado fecha-o. Sem botões.
   *  Mede a distância do centro do livro ao raio da lanterna (em metros), por isso é igualmente fácil perto ou longe. */
  tick(t, dtMs) {
    const sc = this.el.sceneEl;
    if (!(sc.is('vr-mode') || sc.is('ar-mode'))) return;
    if (!this.vr) this.attachToHand();                       // caso o evento do comando tenha chegado antes de estarmos prontos
    if (!this.vr || DR.state.phase !== 'playing' || DR.state.modal) return;
    const beam = sc.systems.torch.beam;
    if (!this.bp) { this.bp = new THREE.Vector3(); this.tv = new THREE.Vector3(); this.aimT = 0; this.awayT = 0; }
    this.el.object3D.getWorldPosition(this.bp);
    this.tv.copy(this.bp).sub(beam.origin);
    const along = this.tv.dot(beam.dir);                     // distância ao longo do raio
    const off = this.tv.addScaledVector(beam.dir, -along).length();    // distância perpendicular ao raio
    const near = along > 0.05 && along < 1.3;
    const onBook = near && off < (this.open ? 0.32 : 0.15);  // 15 cm para abrir, 32 cm para o manter aberto
    const dt = Math.min(dtMs, 100) / 1000;
    if (onBook) { this.aimT += dt; this.awayT = 0; } else { this.awayT += dt; this.aimT = 0; }
    if (!this.open && this.aimT > 0.35) this.toggle();
    else if (this.open && this.awayT > 1.2) this.toggle();
  },

  attachToHand() {
    const hand = document.getElementById('handL');
    if (!hand || !hand.object3D) return;
    hand.object3D.add(this.el.object3D);
    this.vr = true; this.setPose(false, true);
    const m = hand.getObject3D('mesh'); if (m) m.visible = false;
  },

  /** Poses (posição, rotação, escala) conforme está na cabeça ou no comando. */
  poses() {
    return this.vr
      ? { rest: ['0 0.02 -0.09', '-85 0 0', 1], open: ['0 0.1 -0.14', '-58 0 0', 1.25] }
      : { rest: ['-0.17 -0.2 -0.4', '-55 18 8', 1], open: ['-0.05 -0.07 -0.32', '-8 6 0', 1.75] };
  },

  /** Aplica a pose: com animação (o evento declarado no HTML) ou de imediato. */
  setPose(open, instant) {
    const P = this.poses()[open ? 'open' : 'rest'], el = this.el;
    el.setAttribute('animation__pos' + (open ? '2' : ''), 'to', P[0]);
    el.setAttribute('animation__rot' + (open ? '2' : ''), 'to', P[1]);
    el.setAttribute('animation__scl' + (open ? '2' : ''), 'to', `${P[2]} ${P[2]} ${P[2]}`);
    if (instant) {
      const [x, y, z] = P[0].split(' ').map(Number), [rx, ry, rz] = P[1].split(' ').map(Number);
      el.object3D.position.set(x, y, z);
      el.object3D.rotation.set(THREE.MathUtils.degToRad(rx), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz));
      el.object3D.scale.setScalar(P[2]);
    }
  },

  toggle() {
    this.open = !this.open;
    this.setPose(this.open);
    const ev = this.open ? 'book-open' : 'book-close';
    this.el.emit(ev);
    this.cover.emit(ev);
    if (this.open) {
      this.page = DR.book.latest();
      this.pageEl.setAttribute('visible', true);
      this.draw();
    } else {
      setTimeout(() => { if (!this.open) this.pageEl.setAttribute('visible', false); }, 450);
    }
    document.getElementById('book-nav').classList.toggle('hidden', !this.open || this.vr);
    DR.audio.click();
  },

  turn(d) {
    const n = DR.book.pages().length;
    const p = Math.max(0, Math.min(n - 1, this.page + d));
    if (p === this.page) return;
    this.page = p;
    DR.audio.click();
    this.draw();
  },

  draw() {
    const n = DR.book.pages().length;
    this.page = Math.min(this.page, n - 1);
    DR.book.draw(this.canvas.getContext('2d'), this.canvas.width, this.canvas.height, this.page);
    const m = this.pageEl.getObject3D('mesh');
    if (m && m.material.map) m.material.map.needsUpdate = true;
    document.getElementById('book-count').textContent = (this.page + 1) + ' / ' + n;
    document.getElementById('book-prev').disabled = this.page <= 0;
    document.getElementById('book-next').disabled = this.page >= n - 1;
  },
});
