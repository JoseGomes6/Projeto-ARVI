/* THE DARK ROOM — leitura da sala em realidade mista.
 * Usa o WebXR Plane Detection: o Quest já mapeou a sala (Configuração do espaço) e entrega os planos
 * detetados (chão, teto, paredes, mesas…) com pose, contorno e, quando sabe, uma etiqueta semântica.
 * Estes planos são convertidos em âncoras {pos, normal, kind} espalhadas pelas superfícies reais;
 * o Layout usa-as para pendurar números, símbolos e peças pela sala. */
AFRAME.registerComponent('plane-scanner', {
  init() {
    this.active = false;
    this.planes = new Map();
    this.root = new THREE.Group();
    this.el.object3D.add(this.root);
    this.m4 = new THREE.Matrix4();
    this._finish = () => this.done();
  },

  /* Devolve uma promessa com as âncoras. Resolve vazia se o dispositivo não suportar a deteção. */
  start() {
    this.planes.clear();
    this.clearOutlines();
    this.t0 = performance.now();
    this.checked = false;
    this.active = true;
    this.lastCount = 0; this.lastChange = this.t0;
    DR.state.scanning = true;
    DR.ui.placing(0, 3, 'Olha devagar à tua volta: paredes, mesas e chão. Os contornos a vermelho são o que o Quest reconheceu. A ou X concluem.', 'A ler a sala…');
    return new Promise((resolve) => { this.resolve = resolve; });
  },

  clearOutlines() {
    while (this.root.children.length) { const c = this.root.children.pop(); c.geometry && c.geometry.dispose(); }
  },

  done(force) {
    if (!this.active) return;
    this.active = false;
    DR.state.scanning = false;
    const anchors = force ? [] : this.buildAnchors();
    if (!force) this.buildOcclusion();
    this.clearOutlines();
    this.resolve(anchors);
  },

  tick() {
    if (!this.active) return;
    const sc = this.el.sceneEl, frame = sc.frame;
    if (!frame) return;
    const now = performance.now();
    if (!this.checked) {
      this.checked = true;
      if (!frame.detectedPlanes) { this.done(true); return; }       // sem plane-detection neste browser
    }
    const ref = sc.renderer.xr.getReferenceSpace();
    const seen = new Set();
    frame.detectedPlanes.forEach((p) => {
      const pose = frame.getPose(p.planeSpace, ref);
      if (!pose) return;
      seen.add(p);
      let e = this.planes.get(p);
      if (!e || e.changed !== p.lastChangedTime) {
        if (e && e.line) { this.root.remove(e.line); e.line.geometry.dispose(); }
        e = { plane: p, changed: p.lastChangedTime, label: (p.semanticLabel || '').toLowerCase().replace(/[_-]/g, ' '), orientation: p.orientation };
        e.poly = Array.from(p.polygon || []).map((q) => ({ x: q.x, z: q.z }));
        e.line = this.makeOutline(e.poly);
        this.root.add(e.line);
        this.planes.set(p, e);
      }
      e.matrix = new THREE.Matrix4().fromArray(pose.transform.matrix);
      e.line.matrix.copy(e.matrix); e.line.matrixAutoUpdate = false; e.line.matrixWorldNeedsUpdate = true;
    });
    this.planes.forEach((e, p) => { if (!seen.has(p)) { this.root.remove(e.line); e.line.geometry.dispose(); this.planes.delete(p); } });

    const n = this.planes.size;
    if (n !== this.lastCount) { this.lastCount = n; this.lastChange = now; DR.ui.placing(n, 3, undefined, n ? 'A ler a sala… ' + n + ' superfícies reconhecidas.' : 'A ler a sala…'); }
    const elapsed = now - this.t0;
    if (n === 0 && elapsed > 12000) this.done(true);                  // nada detetado: cai para a marcação à mão
    else if (n >= 3 && elapsed > 9000 && now - this.lastChange > 3500) this.done();   // estabilizou
    else if (elapsed > 40000) this.done();
  },

  /* Máscaras de profundidade: os planos reais passam a tapar as pistas que ficam atrás deles
   * (invisíveis, só escrevem profundidade) e a bloquear o feixe, como se a sala fosse sólida. */
  buildOcclusion() {
    const world = document.getElementById('world').object3D;
    const sys = this.el.sceneEl.systems['dr-interaction'];
    const head = new THREE.Vector3(); this.el.sceneEl.camera.getWorldPosition(head);
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide });
    this.planes.forEach((e) => {
      if (!e.matrix || e.poly.length < 3 || /window|screen|lamp|door/.test(e.label)) return;
      const pts = e.poly.map((q) => new THREE.Vector2(q.x, q.z));
      const tris = THREE.ShapeUtils.triangulateShape(pts, []);
      if (!tris.length) return;
      const pos = [];
      tris.forEach((t) => t.forEach((i) => pos.push(e.poly[i].x, 0, e.poly[i].z)));
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      const m = new THREE.Mesh(g, mat);
      // recuado 4 cm para dentro da superfície, para as pistas coladas a ela não ficarem cortadas
      const y = new THREE.Vector3(e.matrix.elements[4], e.matrix.elements[5], e.matrix.elements[6]).normalize();
      const c = new THREE.Vector3().setFromMatrixPosition(e.matrix);
      const side = y.dot(head.clone().sub(c)) >= 0 ? -1 : 1;
      m.matrixAutoUpdate = false;
      m.matrix.copy(e.matrix).multiply(new THREE.Matrix4().makeTranslation(0, 0.04 * side, 0));
      m.renderOrder = -10;
      m.frustumCulled = false;
      world.add(m);
      m.updateMatrixWorld(true);
      sys.solids.push(m);
    });
  },

  makeOutline(poly) {
    const pts = poly.map((q) => new THREE.Vector3(q.x, 0, q.z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: 0xb3121a, transparent: true, opacity: 0.9, depthTest: false }));
    l.renderOrder = 998;
    return l;
  },

  /* planos -> âncoras espalhadas dentro de cada contorno */
  buildAnchors() {
    const out = [];
    const head = new THREE.Vector3(); this.el.sceneEl.camera.getWorldPosition(head);
    const up = new THREE.Vector3(), pos = new THREE.Vector3();
    this.planes.forEach((e) => {
      if (!e.matrix || e.poly.length < 3) return;
      const area = polyArea(e.poly);
      const lb = e.label;
      if (/door/.test(lb)) {                       // porta real: uma âncora no centro do plano, virada para o jogador
        const dc = new THREE.Vector3().setFromMatrixPosition(e.matrix);
        const dn = new THREE.Vector3(e.matrix.elements[4], 0, e.matrix.elements[6]);
        if (dn.lengthSq() < 0.01) dn.set(head.x - dc.x, 0, head.z - dc.z);
        dn.normalize(); if (dn.dot(pos.copy(head).sub(dc)) < 0) dn.negate();
        out.push({ pos: new THREE.Vector3(dc.x, Math.min(dc.y, 1.0), dc.z), normal: dn, kind: 'door' });
        return;
      }
      if (area < 0.15 || /window|screen|lamp/.test(lb)) return;
      up.set(e.matrix.elements[4], e.matrix.elements[5], e.matrix.elements[6]).normalize();   // eixo Y = normal do plano
      const horizontal = Math.abs(up.y) > 0.7;
      const c = new THREE.Vector3().setFromMatrixPosition(e.matrix);
      let kind, max;
      if (horizontal) {
        if (/ceiling/.test(e.label) || c.y > 1.8) { kind = 'ceiling'; max = 2; up.set(0, -1, 0); }
        else if (c.y < 0.25 || /floor/.test(e.label)) { kind = 'floor'; max = 5; up.set(0, 1, 0); }
        else { kind = c.y < 1.35 ? 'table' : 'object'; max = /table|desk/.test(e.label) ? 8 : 4; up.set(0, 1, 0); }
      } else {
        kind = 'wall'; max = 10;
        up.y = 0; up.normalize();
        if (up.dot(pos.copy(head).sub(c)) < 0) up.negate();            // normal virada para o jogador
      }
      const count = Math.min(max, Math.max(1, Math.round(area * 2.2)));
      const cx = e.poly.reduce((s, q) => s + q.x, 0) / e.poly.length, cz = e.poly.reduce((s, q) => s + q.z, 0) / e.poly.length;
      let tries = 0, got = 0;
      while (got < count && tries++ < count * 40) {
        const b = bbox(e.poly);
        const x = DR.util.rand(b.x0, b.x1), z = DR.util.rand(b.z0, b.z1);
        const sx = cx + (x - cx) * 0.85, sz = cz + (z - cz) * 0.85;      // afasta das bordas
        if (!inside(e.poly, sx, sz)) continue;
        pos.set(sx, 0, sz).applyMatrix4(e.matrix);
        if (kind === 'wall' && (pos.y < 0.4 || pos.y > 2.2)) continue;
        out.push({ pos: pos.clone(), normal: up.clone(), kind });
        got++;
      }
    });
    return out;
  },
});

function polyArea(p) { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i].x * q.z - q.x * p[i].z; } return Math.abs(a) / 2; }
function bbox(p) { return { x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), z0: Math.min(...p.map((q) => q.z)), z1: Math.max(...p.map((q) => q.z)) }; }
function inside(p, x, z) {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if ((p[i].z > z) !== (p[j].z > z) && x < ((p[j].x - p[i].x) * (z - p[i].z)) / (p[j].z - p[i].z) + p[i].x) c = !c;
  }
  return c;
}

/* Mantém a sala presa ao mundo real: cria uma âncora WebXR na origem e, em cada imagem, aplica a
 * sua pose a #room e #world. Se o Quest recentra ou corrige o seu mapa, as pistas acompanham-no. */
AFRAME.registerComponent('world-anchor', {
  init() { this.anchor = null; this.pending = false; this.targets = []; },
  async begin() {
    const sc = this.el, frame = sc.frame;
    this.targets = [document.getElementById('room'), document.getElementById('world')].filter(Boolean);
    if (!sc.is('ar-mode') || !frame || !frame.createAnchor) return;
    try {
      const ref = sc.renderer.xr.getReferenceSpace();
      this.anchor = await frame.createAnchor(new XRRigidTransform({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }), ref);
    } catch (e) { console.warn('Âncora do mundo indisponível:', e); this.anchor = null; }
  },
  tick() {
    const sc = this.el, frame = sc.frame;
    if (!this.anchor || !frame || !sc.is('ar-mode')) return;
    const pose = frame.getPose(this.anchor.anchorSpace, sc.renderer.xr.getReferenceSpace());
    if (!pose) return;
    const m = new THREE.Matrix4().fromArray(pose.transform.matrix);
    this.targets.forEach((t) => { t.object3D.matrixAutoUpdate = false; t.object3D.matrix.copy(m); t.object3D.matrixWorldNeedsUpdate = true; });
  },
});
