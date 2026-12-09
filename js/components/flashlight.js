/* THE DARK ROOM — lanterna.
 * O aspeto (luz spot e modelo torneado em alumínio) está declarado em HTML no index.html (#torch).
 * Este componente trata do comportamento: expõe a geometria do feixe ao resto do jogo (sistema "torch"),
 * desenha o cone de poeira, aponta a lanterna para a mira, liga/desliga, foca, pisca e passa para o comando em VR. */
AFRAME.registerSystem('torch', {
  init() {
    this.comp = null;
    this.beam = { origin: new THREE.Vector3(), dir: new THREE.Vector3(0, 0, -1), halfAngle: 0.3, cosOuter: 0.95, on: true };
  },
  tick() {
    if (this.comp) this.comp.getBeam(this.beam);
  },
});

AFRAME.registerComponent('flashlight', {
  schema: {
    intensity: { default: 15 },
    minAngle: { default: 10 },   // graus (feixe fechado)
    maxAngle: { default: 26 },   // graus (feixe aberto)
    color: { default: '#ffedd2' },
  },

  init() {
    const el = this.el;
    this.holder = el.object3D;
    this.mount = el.querySelector('#lamp');        // posição da lanterna (cabeça ou comando)
    this.lamp = el.querySelector('#lamp-sway');    // a própria lanterna (com o tremor)
    this.spot = el.querySelector('#spot');
    this.lens = el.querySelector('#lamp-lens');
    this.led = el.querySelector('#lamp-led');
    this.halo = el.querySelector('#lamp-halo');
    this.model = el.querySelector('#lamp-model');
    this.focus = 0.45;
    this.on = true;
    this.flickerUntil = 0;
    this.light = null;
    this.onController = false;

    // cone volumétrico (poeira iluminada): muito subtil, para não criar um contorno duro
    const g = new THREE.ConeGeometry(1, 1, 40, 1, true);
    g.translate(0, -0.5, 0);
    g.rotateX(Math.PI / 2);
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uColor: { value: new THREE.Color(this.data.color) }, uOpacity: { value: 0.045 } },
      vertexShader: `
        varying vec3 vN; varying vec3 vV; varying float vT;
        void main(){
          vN = normalize(normalMatrix * normal);
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vV = normalize(-mv.xyz);
          vT = clamp(-position.z, 0.0, 1.0);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform vec3 uColor; uniform float uOpacity;
        varying vec3 vN; varying vec3 vV; varying float vT;
        void main(){
          float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6);
          float a = edge * pow(1.0 - vT, 1.8) * smoothstep(0.0, 0.08, vT) * uOpacity;
          gl_FragColor = vec4(uColor, a);
        }`,
    });
    this.cone = new THREE.Mesh(g, m);
    this.cone.frustumCulled = false;
    this.cone.renderOrder = 3;
    this.lamp.object3D.add(this.cone);

    // convergência dinâmica: a lanterna aponta sempre para o ponto que a mira (centro do ecrã) está a ver
    this.cp = new THREE.Vector3(); this.cd = new THREE.Vector3(); this.tp = new THREE.Vector3();
    this.q = new THREE.Quaternion(); this.fwd = new THREE.Vector3(0, 0, -1); this.rc = new THREE.Raycaster();
    this.dist = 4;
    this.setMode(false);
    this.applyFocus();
    this.sys = el.sceneEl.systems.torch;
    this.sys.comp = this;
    this.model.addEventListener('loaded', () => this.addReflections());

    this._toggle = () => this.toggle();
    this._focus = (d) => { this.focus = THREE.MathUtils.clamp(this.focus - d.delta * 0.08, 0, 1); this.applyFocus(); };
    this._flicker = (d) => { this.flickerUntil = performance.now() + ((d && d.ms) || 700); };
    DR.bus.on('torch-toggle', this._toggle);
    DR.bus.on('torch-focus', this._focus);
    DR.bus.on('torch-flicker', this._flicker);

    // Em VR a lanterna passa para o comando direito (apontamento real "targetRay").
    const hand = document.getElementById('handR');
    if (hand) {
      const hideModel = () => { const mm = hand.getObject3D('mesh'); if (mm && this.onController) mm.visible = false; };
      hand.addEventListener('controllerconnected', () => {
        hand.object3D.add(this.holder);
        this.holder.position.set(0, 0, 0);
        this.holder.rotation.set(0, 0, 0);
        this.setMode(true);
        hand.setAttribute('raycaster', 'showLine', false);
        hideModel();
      });
      hand.addEventListener('model-loaded', hideModel);
      hand.addEventListener('controllermodelready', hideModel);
      hand.addEventListener('controllerdisconnected', () => {
        const head = document.getElementById('head');
        if (head) head.object3D.add(this.holder);
        this.setMode(false);
        const mm = hand.getObject3D('mesh'); if (mm) mm.visible = true;
      });
    }
  },

  /** Cabeça (primeira pessoa: em baixo à direita) ou comando (na lanterna segura-se pelo cabo). */
  setMode(onController) {
    this.onController = onController;
    const o = this.mount.object3D;
    if (onController) { o.position.set(0, 0, -0.1); o.rotation.set(0, 0, 0); }
    else { o.position.set(0.17, -0.17, -0.45); o.rotation.set(0.05, -0.07, 0); }
  },

  /** Reflexos no metal: um ambiente mínimo (caixas de luz) só para o modelo da lanterna. */
  addReflections() {
    try {
      const sc = new THREE.Scene();
      sc.background = new THREE.Color(0x06060a);
      const box = (w, h, d, x, y, z, c) => { const mm = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: c })); mm.position.set(x, y, z); sc.add(mm); };
      box(6, 0.2, 2, 0, 4, -2, 0xfff0dd); box(0.2, 3, 4, -4, 1, 0, 0xcfd8ff); box(0.2, 2, 3, 4, 0, 1, 0xffd2b0); box(4, 0.2, 0.2, 0, -3, 3, 0x553333);
      const pm = new THREE.PMREMGenerator(this.el.sceneEl.renderer);
      const env = pm.fromScene(sc, 0).texture;
      pm.dispose();
      this.model.object3D.traverse((o) => {
        if (o.isMesh && o.material && o.material.metalness > 0.4) { o.material.envMap = env; o.material.envMapIntensity = 1.5; o.material.needsUpdate = true; }
      });
    } catch (e) { /* sem reflexos: o modelo continua visível */ }
  },

  applyFocus() {
    const D = this.data;
    const deg = THREE.MathUtils.lerp(D.maxAngle, D.minAngle, this.focus);
    this.angle = THREE.MathUtils.degToRad(deg);
    this.spot.setAttribute('light', 'angle', deg);
    const len = 6, r = len * Math.tan(this.angle);
    this.cone.scale.set(r, r, len);
  },

  toggle() {
    this.on = !this.on;
    this.spot.setAttribute('visible', this.on);
    this.cone.visible = this.on;
    this.halo.setAttribute('visible', this.on);
    this.lens.setAttribute('material', 'color', this.on ? '#fff1dc' : '#2a2622');
    this.led.setAttribute('material', 'color', this.on ? '#ff2a2a' : '#3a0808');
    DR.audio.torch(this.on);
  },

  getBeam(out) {
    const o = this.lamp.object3D;
    o.updateWorldMatrix(true, false);
    out.origin.setFromMatrixPosition(o.matrixWorld);
    out.dir.set(0, 0, -1).transformDirection(o.matrixWorld);
    out.halfAngle = this.angle;
    out.cosOuter = Math.cos(this.angle);
    out.on = this.on;
    return out;
  },

  /** Em primeira pessoa, roda a lanterna para o ponto onde a mira bate (parede, móvel…), por isso o centro do feixe
   *  fica sempre em cima do ponto central do ecrã, qualquer que seja a distância. */
  aim() {
    const sc = this.el.sceneEl, cam = sc.camera;
    cam.getWorldPosition(this.cp); cam.getWorldDirection(this.cd);
    const solids = sc.systems['dr-interaction'].solids;
    let d = 6;
    if (solids.length) {
      this.rc.set(this.cp, this.cd); this.rc.far = 8;
      const h = this.rc.intersectObjects(solids, false)[0];
      if (h) d = Math.max(0.6, h.distance);
    }
    this.dist += (d - this.dist) * 0.3;
    this.tp.copy(this.cp).addScaledVector(this.cd, this.dist);
    this.holder.parent.worldToLocal(this.tp);                       // para o espaço da cabeça
    this.tp.sub(this.mount.object3D.position).normalize();
    this.q.setFromUnitVectors(this.fwd, this.tp);
    this.mount.object3D.quaternion.copy(this.q);
  },

  tick(t) {
    if (!this.onController) this.aim();
    // com um painel aberto, a lanterna em primeira pessoa não tapa os botões
    this.model.object3D.visible = !(DR.state.modal && !this.onController);
    if (!this.on) return;
    if (!this.light) this.light = this.spot.getObject3D('light');
    if (!this.light) return;
    let f = 0.965 + 0.035 * Math.sin(t * 0.031) * Math.sin(t * 0.0113);
    if (performance.now() < this.flickerUntil) f *= Math.random() < 0.5 ? 0.1 : 0.9;
    this.light.intensity = this.data.intensity * f;
  },

  remove() {
    DR.bus.off('torch-toggle', this._toggle);
    DR.bus.off('torch-focus', this._focus);
    DR.bus.off('torch-flicker', this._flicker);
    if (this.sys.comp === this) this.sys.comp = null;
  },
});
