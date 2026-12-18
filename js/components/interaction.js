/* THE DARK ROOM — sistema de interação / deteção de colisões.
 * Um raio parte do feixe da lanterna (controlador) ou do centro da vista (cabeça) e é testado
 * contra todos os objetos "interactable" e contra a geometria sólida da sala (oclusão).
 * O alvo atual recebe o evento "interact" quando o jogador carrega em E / clica / prime o gatilho. */
AFRAME.registerSystem('dr-interaction', {
  init() {
    this.solids = [];        // meshes que bloqueiam luz e raio
    this.targets = [];       // entidades com o componente "interactable"
    this.hover = null;
    this.ray = new THREE.Raycaster();
    this.o = new THREE.Vector3();
    this.d = new THREE.Vector3();
    this.tmp = new THREE.Vector3();
    DR.bus.on('action', () => this.activate());
  },

  addSolids(root) { root.traverse((o) => { if (o.isMesh) this.solids.push(o); }); },
  clearSolids() { this.solids.length = 0; },
  register(el) { if (!this.targets.includes(el)) this.targets.push(el); },
  unregister(el) {
    this.targets = this.targets.filter((e) => e !== el);
    if (this.hover === el) this.setHover(null);
  },

  /** Raio de pontaria: controlador (se a lanterna lá estiver) ou centro da câmara. */
  aim(o, d) {
    const torch = this.el.systems.torch;
    if (torch.comp && torch.comp.onController) { o.copy(torch.beam.origin); d.copy(torch.beam.dir); return; }
    const cam = this.el.camera;
    cam.getWorldPosition(o);
    cam.getWorldDirection(d);
  },

  /** Interação ativa a jogar, ou no painel final (fim de jogo). */
  active() { const st = DR.state; return st.phase === 'playing' || (st.phase === 'ended' && st.modal); },

  available(el) {
    const c = el.components.interactable;
    if (!c || !c.data.enabled) return false;
    if (DR.state.modal !== c.data.modal) return false;
    const hc = el.components['hidden-clue'];
    if (hc && hc.r < 0.55) return false;
    return true;
  },

  setHover(el) {
    if (el === this.hover) return;
    if (this.hover) this.hover.emit('hover-end');
    this.hover = el;
    const label = el ? el.components.interactable.data.label : null;
    if (el) { el.emit('hover-start'); DR.ui.prompt(label); } else DR.ui.prompt(null);
    DR.bus.emit('hover', label);
  },

  tick() {
    if (!this.active()) { if (this.hover) this.setHover(null); if (this.dot) this.dot.visible = false; if (this.laser) this.laser.visible = false; return; }
    this.aim(this.o, this.d);
    this.ray.set(this.o, this.d);
    this.ray.far = 7;
    const modal = DR.state.modal;
    let best = null, bestD = Infinity, bestP = null;
    for (const el of this.targets) {
      if (!this.available(el)) continue;
      const hits = this.ray.intersectObject(el.object3D, true);
      if (hits.length) {
        if (hits[0].distance < bestD) { bestD = hits[0].distance; best = el; bestP = hits[0].point; }
      } else if (!modal && el.components['hidden-clue']) {
        // assistência de mira: pistas já reveladas aceitam um pequeno desvio angular
        el.object3D.getWorldPosition(this.tmp);
        this.tmp.sub(this.o);
        const dist = this.tmp.length();
        if (dist < 5 && Math.acos(THREE.MathUtils.clamp(this.tmp.divideScalar(dist).dot(this.d), -1, 1)) < 0.075 && dist < bestD) {
          bestD = dist; best = el;
        }
      }
    }
    if (best && !modal && this.solids.length) {
      const s = this.ray.intersectObjects(this.solids, false)[0];
      if (s && s.distance < bestD - 0.09) best = null;
    }
    this.setHover(best);
    // ponto de mira nos botões (teclado, altar, menus): mostra exatamente onde estás a apontar
    if (!this.dot) {
      this.dot = new THREE.Mesh(new THREE.SphereGeometry(0.006, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffd08a, depthTest: false, transparent: true, toneMapped: false }));
      this.dot.renderOrder = 10015; this.el.object3D.add(this.dot);
    }
    const onButton = best && bestP && best.components['ui-button'];
    this.dot.visible = !!onButton;
    if (onButton) this.dot.position.copy(bestP);
    // em pausa a sala e o feixe ficam escondidos: um raio fino mostra para onde apontas
    if (!this.laser) {
      const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]);
      this.laser = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffd08a, transparent: true, opacity: 0.7, depthTest: false, toneMapped: false }));
      this.laser.renderOrder = 10014; this.laser.frustumCulled = false; this.el.object3D.add(this.laser);
    }
    const showLaser = !!DR.state.paused;
    this.laser.visible = showLaser;
    if (showLaser) {
      const len = onButton ? this.o.distanceTo(bestP) : 1.6;
      const pos = this.laser.geometry.attributes.position;
      pos.setXYZ(0, this.o.x, this.o.y, this.o.z);
      pos.setXYZ(1, this.o.x + this.d.x * len, this.o.y + this.d.y * len, this.o.z + this.d.z * len);
      pos.needsUpdate = true;
    }
  },

  activate() {
    if (!this.active() || !this.hover) return;
    DR.audio.click();
    DR.haptic('right', 0.35, 30);
    this.hover.emit('interact');
  },
});

AFRAME.registerComponent('interactable', {
  schema: { label: { default: 'Examinar' }, enabled: { default: true }, modal: { default: false } },
  init() { this.sys = this.el.sceneEl.systems['dr-interaction']; this.sys.register(this.el); },
  remove() { this.sys.unregister(this.el); },
});
