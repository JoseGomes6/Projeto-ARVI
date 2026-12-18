/* THE DARK ROOM — leitura da sala em realidade mista.
 * Usa o WebXR Plane Detection: o Quest já mapeou a sala (Configuração do espaço) e entrega os planos
 * detetados (chão, teto, paredes, mesas…) com pose, contorno e, quando sabe, uma etiqueta semântica.
 * Estes planos são convertidos em âncoras {pos, normal, kind} espalhadas pelas superfícies reais;
 * o Layout usa-as para pendurar números, símbolos e peças pela sala. */
AFRAME.registerComponent('plane-scanner', {
  init() {
    this.active = false;
    this.planes = new Map();
    this.meshes = new Map();
    this.root = new THREE.Group();
    this.el.object3D.add(this.root);
    this.m4 = new THREE.Matrix4();
    this._finish = () => this.done();
  },

  /* Devolve uma promessa com as âncoras. Resolve vazia se o dispositivo não suportar a deteção. */
  start() {
    this.planes.clear(); this.meshes.clear();
    this.clearOutlines();
    this.t0 = performance.now();
    this.checked = false;
    this.active = true;
    this.lastCount = 0; this.lastChange = this.t0;
    DR.state.scanning = true;
    DR.ui.placing(0, 3, 'Anda e olha devagar à tua volta: paredes, mesas e chão. Os contornos a vermelho são o que o Quest reconheceu. Quando a sala estiver toda lida, A ou X concluem.', 'A ler a sala…');
    return new Promise((resolve) => { this.resolve = resolve; });
  },

  clearOutlines() {
    while (this.root.children.length) { const c = this.root.children.pop(); c.geometry && c.geometry.dispose(); }
  },

  done(force) {
    if (!this.active) return;
    this.active = false;
    DR.state.scanning = false;
    let anchors = [];
    if (!force) {
      const doors = this.buildAnchors().filter((a) => a.kind === 'door');
      const meshA = this.meshes.size ? this.meshAnchors() : [];
      // primeiro as máscaras (a sala sólida), depois só ficam os pontos que se veem de onde o jogador está
      if (meshA.length >= 10) { this.buildMeshOcclusion(); anchors = this.keepVisible(meshA, 0.04).concat(doors); }
      else { this.buildOcclusion(); anchors = this.keepVisible(this.buildAnchors(), 0.015); }
    }
    this.clearOutlines();
    this.resolve(anchors);
  },

  tick() { try { this._tick(); } catch (e) { DR.reportError('plane-scanner', e); } },
  _tick() {
    if (!this.active) return;
    const sc = this.el.sceneEl, frame = sc.frame;
    if (!frame) return;
    const now = performance.now();
    if (!this.checked) {
      this.checked = true;
      if (!frame.detectedPlanes && !frame.detectedMeshes) { this.done(true); return; }   // sem deteção neste browser
    }
    const ref = sc.renderer.xr.getReferenceSpace();
    const seen = new Set();
    (frame.detectedPlanes || []).forEach((p) => {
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

    this.readMeshes(frame, ref);
    const n = this.planes.size + this.meshes.size;
    if (n !== this.lastCount) { this.lastCount = n; this.lastChange = now; DR.ui.placing(n, 3, undefined, n ? 'A ler a sala… ' + this.planes.size + ' planos, ' + this.meshes.size + ' malhas.' : 'A ler a sala…'); }
    const elapsed = now - this.t0;
    if (n === 0 && elapsed > 12000) this.done(true);                  // nada detetado: cai para a marcação à mão
    else if (n >= 3 && elapsed > 15000 && now - this.lastChange > 5000) this.done();   // estabilizou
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
      if (!e.matrix || e.poly.length < 3 || /screen|lamp/.test(e.label)) return;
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
      m.userData.src = { plane: e.plane, recess: 0.04 * side };
      DR.bound.masks.push(m);
      m.renderOrder = -10;
      m.frustumCulled = false;
      world.add(m);
      m.updateMatrixWorld(true);
      sys.solids.push(m);
    });
  },

  /* Malha 3D da sala (mesh-detection): geometria real de paredes, chão e móveis, incluindo objetos sem plano. */
  readMeshes(frame, ref) {
    if (!frame.detectedMeshes || DR.state.useMesh === false) return;
    const seen = new Set();
    frame.detectedMeshes.forEach((m) => {
      const pose = frame.getPose(m.meshSpace, ref);
      if (!pose) return;
      seen.add(m);
      let e = this.meshes.get(m);
      if (!e || e.changed !== m.lastChangedTime) {
        if (e && e.obj) { this.root.remove(e.obj); e.obj.geometry.dispose(); }
        e = { changed: m.lastChangedTime, label: (m.semanticLabel || '').toLowerCase().replace(/[_-]/g, ' '), verts: Float32Array.from(m.vertices), idx: Uint32Array.from(m.indices) };
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(e.verts, 3));
        g.setIndex(new THREE.BufferAttribute(e.idx, 1));
        e.obj = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0xb3121a, wireframe: true, transparent: true, opacity: 0.35, depthTest: false }));
        e.obj.renderOrder = 10003; e.obj.frustumCulled = false; e.obj.matrixAutoUpdate = false;
        this.root.add(e.obj);
        this.meshes.set(m, e);
      }
      e.matrix = new THREE.Matrix4().fromArray(pose.transform.matrix);
      e.obj.matrix.copy(e.matrix); e.obj.matrixWorldNeedsUpdate = true;
    });
    this.meshes.forEach((e, m) => { if (!seen.has(m)) { this.root.remove(e.obj); e.obj.geometry.dispose(); this.meshes.delete(m); } });
  },

  meshTriangles() {
    const head = new THREE.Vector3(); this.el.sceneEl.camera.getWorldPosition(head);
    const tris = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), ab = new THREE.Vector3();
    this.meshes.forEach((e) => {
      if (!e.matrix || /screen|lamp|window/.test(e.label)) return;
      for (let i = 0; i + 2 < e.idx.length; i += 3) {
        a.fromArray(e.verts, e.idx[i] * 3).applyMatrix4(e.matrix);
        b.fromArray(e.verts, e.idx[i + 1] * 3).applyMatrix4(e.matrix);
        c.fromArray(e.verts, e.idx[i + 2] * 3).applyMatrix4(e.matrix);
        n.copy(b).sub(a); ab.copy(c).sub(a); n.cross(ab);
        const area = n.length() / 2;
        if (area < 0.002) continue;
        n.normalize();
        tris.push({ a: a.clone(), b: b.clone(), c: c.clone(), n: n.clone(), area, label: e.label });
      }
    });
    // o sentido dos triângulos pode vir invertido: no chão (junto ao 0) a normal tem de apontar para cima
    let up = 0, down = 0;
    tris.forEach((t) => { if (Math.abs(t.n.y) > 0.9 && t.a.y < 0.2) { if (t.n.y > 0) up++; else down++; } });
    if (down > up) tris.forEach((t) => t.n.negate());
    tris.head = head;
    return tris;
  },

  meshAnchors() {
    const tris = this.meshTriangles(), head = tris.head, out = [];
    if (tris.length < 40) return out;
    const buckets = { wall: [], floor: [], table: [], object: [], ceiling: [] };
    const cen = new THREE.Vector3();
    tris.forEach((t) => {
      cen.copy(t.a).add(t.b).add(t.c).multiplyScalar(1 / 3);
      t.cy = cen.y; t.c3 = cen.clone();
      let k = null;
      if (Math.abs(t.n.y) < 0.3) { if (cen.y > 0.4 && cen.y < 2.2 && t.n.dot(cen.clone().sub(head).setY(0).normalize()) < 0) k = 'wall'; }
      else if (t.n.y > 0.85) k = cen.y < 0.25 ? 'floor' : cen.y < 1.35 ? 'table' : null;
      else if (t.n.y < -0.85 && cen.y > 1.8) k = 'ceiling';
      if (k) buckets[k].push(t);
    });
    const want = { wall: 22, floor: 8, table: 12, ceiling: 2, object: 0 }, gap = { wall: 0.6, floor: 0.9, table: 0.35, ceiling: 1.5, object: 1 };
    Object.keys(want).forEach((k) => {
      const list = buckets[k]; if (!list.length) return;
      const total = list.reduce((s, t) => s + t.area, 0), got = [];
      for (let tries = 0; got.length < want[k] && tries < want[k] * 60; tries++) {
        let r = Math.random() * total, t = list[0];
        for (const x of list) { r -= x.area; if (r <= 0) { t = x; break; } }
        let u = Math.random(), v = Math.random(); if (u + v > 1) { u = 1 - u; v = 1 - v; }
        const p = t.a.clone().addScaledVector(t.b.clone().sub(t.a), u).addScaledVector(t.c.clone().sub(t.a), v);
        if (got.some((q) => q.distanceTo(p) < gap[k])) continue;
        got.push(p);
        out.push({ pos: p, normal: t.n.clone(), kind: k });
      }
    });
    return out;
  },

  /* Só ficam pontos que se veem do meio da sala: nada atrás do sofá, debaixo da mesa ou dentro de um móvel.
   * Cada ponto tem de ter linha de vista livre até à posição do jogador (no fim da leitura) ou até ao centro da sala,
   * à altura dos olhos. lift: quanto a pista fica afastada da superfície (malha com relevo → mais afastada). */
  keepVisible(list, lift) {
    const solids = this.el.sceneEl.systems['dr-interaction'].solids;
    const head = new THREE.Vector3(); this.el.sceneEl.camera.getWorldPosition(head);
    const pts = list.filter((a) => a.kind !== 'door');
    const centre = new THREE.Vector3();
    pts.forEach((a) => centre.add(a.pos)); if (pts.length) centre.divideScalar(pts.length);
    centre.y = 1.5;
    const eyes = [head, centre];
    const rc = new THREE.Raycaster(), o = new THREE.Vector3(), d = new THREE.Vector3();
    const ok = [], hidden = [];
    list.forEach((a) => {
      a.lift = lift;
      if (a.kind === 'door' || !solids.length) { ok.push(a); return; }
      o.copy(a.pos).addScaledVector(a.normal, 0.06);
      const seen = eyes.some((e) => {
        d.copy(e).sub(o); const dist = d.length(); if (dist < 0.1) return true;
        rc.set(o, d.divideScalar(dist)); rc.far = dist - 0.05;
        return rc.intersectObjects(solids, false).length === 0;
      });
      (seen ? ok : hidden).push(a);
    });
    this.hiddenCount = hidden.length;
    // se quase nada passar (sala mal lida), não ficar sem pistas: junta os escondidos no fim
    return ok.filter((a) => a.kind !== 'door').length >= 8 ? ok : ok.concat(hidden);
  },

  /* Máscara de profundidade a partir da malha real (esconde pistas atrás de qualquer objeto mapeado). */
  buildMeshOcclusion() {
    const world = document.getElementById('world').object3D;
    const sys = this.el.sceneEl.systems['dr-interaction'];
    const mat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 });
    this.meshes.forEach((e) => {
      if (!e.matrix || /screen|lamp/.test(e.label)) return;
      const m = new THREE.Mesh(e.obj.geometry.clone(), mat);
      m.matrixAutoUpdate = false; m.matrix.copy(e.matrix);
      m.renderOrder = -10; m.frustumCulled = false;
      world.add(m); m.updateMatrixWorld(true);
      sys.solids.push(m);
    });
  },

  makeOutline(poly) {
    const pts = poly.map((q) => new THREE.Vector3(q.x, 0, q.z));
    const g = new THREE.BufferGeometry().setFromPoints(pts);
    const l = new THREE.LineLoop(g, new THREE.LineBasicMaterial({ color: 0xb3121a, transparent: true, opacity: 0.9, depthTest: false }));
    l.renderOrder = 10003;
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
        else if (c.y < 0.25 || /floor/.test(e.label)) { kind = 'floor'; max = 8; up.set(0, 1, 0); }
        else { kind = c.y < 1.35 ? 'table' : 'object'; max = /table|desk/.test(e.label) ? 8 : 4; up.set(0, 1, 0); }
      } else {
        kind = 'wall'; max = 16;
        up.y = 0; up.normalize();
        if (up.dot(pos.copy(head).sub(c)) < 0) up.negate();            // normal virada para o jogador
      }
      const inv = e.matrix.clone().invert();
      const count = Math.min(max, Math.max(1, Math.round(area * 3)));
      const cx = e.poly.reduce((s, q) => s + q.x, 0) / e.poly.length, cz = e.poly.reduce((s, q) => s + q.z, 0) / e.poly.length;
      let tries = 0, got = 0;
      while (got < count && tries++ < count * 40) {
        const b = bbox(e.poly);
        const x = DR.util.rand(b.x0, b.x1), z = DR.util.rand(b.z0, b.z1);
        const sx = cx + (x - cx) * 0.85, sz = cz + (z - cz) * 0.85;      // afasta das bordas
        if (!inside(e.poly, sx, sz)) continue;
        pos.set(sx, 0, sz).applyMatrix4(e.matrix);
        if (kind === 'wall' && (pos.y < 0.4 || pos.y > 2.2)) continue;
        const loc = new THREE.Vector3(sx, 0, sz);
        out.push({ pos: pos.clone(), normal: up.clone(), kind, src: { plane: e.plane, local: loc, nLocal: up.clone().transformDirection(inv) } });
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

/* Mantém a sala presa ao mundo real, em cada imagem:
 *  1) uma âncora WebXR na origem (criada dentro de uma imagem ativa, senão o browser recusa) leva #room e #world
 *     para onde o Quest decidir que fica o mundo, se ele corrigir ou recentrar o seu mapa;
 *  2) cada pista e cada máscara que nasceu num plano segue esse plano: se o Quest refinar o plano, a pista acompanha-o. */
AFRAME.registerComponent('world-anchor', {
  init() { this.anchor = null; this.want = false; this.targets = []; this.A = new THREE.Matrix4(); this.Ai = new THREE.Matrix4(); this.P = new THREE.Matrix4(); this.p = new THREE.Vector3(); this.n = new THREE.Vector3(); this.T = new THREE.Matrix4(); },
  async begin() {
    this.targets = [document.getElementById('room'), document.getElementById('world')].filter(Boolean);
    this.want = this.el.is('ar-mode');          // a âncora cria-se no próximo tick, dentro de uma imagem ativa
  },
  tick() { try { this._tick(); } catch (e) { DR.reportError('world-anchor', e); } },
  _tick() {
    const sc = this.el, frame = sc.frame;
    if (!frame || !sc.is('ar-mode') || !this.targets.length) return;
    const ref = sc.renderer.xr.getReferenceSpace();
    if (this.want && !this.anchor && frame.createAnchor) {
      this.want = false;
      frame.createAnchor(new XRRigidTransform({ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0, w: 1 }), ref)
        .then((a) => { this.anchor = a; }).catch((e) => console.warn('Âncora do mundo indisponível:', e));
    }
    this.A.identity();
    if (this.anchor) {
      const pose = frame.getPose(this.anchor.anchorSpace, ref);
      if (pose) this.A.fromArray(pose.transform.matrix);
    }
    this.targets.forEach((t) => { t.object3D.matrixAutoUpdate = false; t.object3D.matrix.copy(this.A); t.object3D.matrixWorldNeedsUpdate = true; });
    this.Ai.copy(this.A).invert();
    // pistas coladas a planos
    DR.bound.clues = DR.bound.clues.filter((el) => el.parentNode);
    DR.bound.clues.forEach((el) => {
      const s = el.planeSrc;
      let pose = null;
      try { pose = frame.getPose(s.plane.planeSpace, ref); } catch (e) { pose = null; }   // plano que o Quest deixou de seguir
      if (!pose) return;
      this.P.fromArray(pose.transform.matrix);
      this.p.copy(s.local).applyMatrix4(this.P);
      this.n.copy(s.nLocal).transformDirection(this.P);
      this.p.addScaledVector(this.n, s.lift).applyMatrix4(this.Ai);
      el.object3D.position.copy(this.p);
    });
    DR.bound.masks.forEach((m) => {
      const s = m.userData.src;
      let pose = null;
      try { pose = frame.getPose(s.plane.planeSpace, ref); } catch (e) { pose = null; }
      if (!pose) return;
      this.P.fromArray(pose.transform.matrix);
      m.matrix.copy(this.Ai).multiply(this.P).multiply(this.T.makeTranslation(0, s.recess, 0));
      m.matrixWorldNeedsUpdate = true;
    });
  },
});

/* Zona de jogo (boundary do Quest). Em RM o jogador anda a pé e não pode sair da boundary, por isso as pistas
 * têm de ficar ao alcance de dentro dela.
 *  - Se o Quest der a boundary desenhada (espaço 'bounded-floor'), usa-se esse polígono (com 0,5 m de folga para as paredes);
 *  - se não (boundary estacionária, o círculo no chão), usa-se um círculo de 3 m à volta de onde o jogador está. */
AFRAME.registerComponent('play-bounds', {
  init() { this.poly = null; this.space = null; this.asked = false; },
  tick() { try { this._tick(); } catch (e) { DR.reportError('play-bounds', e); } },
  _tick() {
    const sc = this.el, frame = sc.frame;
    if (!sc.is('ar-mode') || !frame) return;
    const session = sc.renderer.xr.getSession();
    if (!this.asked && session) {
      this.asked = true;
      session.requestReferenceSpace('bounded-floor').then((s) => { this.space = s; }).catch(() => { this.space = null; });
    }
    if (this.space && !this.poly && this.space.boundsGeometry && this.space.boundsGeometry.length >= 3) {
      const pose = frame.getPose(this.space, sc.renderer.xr.getReferenceSpace());
      if (!pose) return;
      const m = new THREE.Matrix4().fromArray(pose.transform.matrix), v = new THREE.Vector3();
      this.poly = Array.from(this.space.boundsGeometry).map((p) => { v.set(p.x, 0, p.z).applyMatrix4(m); return { x: v.x, z: v.z }; });
    }
  },
});

DR.bounds = {
  /** Distância (no chão) de um ponto ao polígono: 0 se estiver dentro. */
  outside(poly, x, z) {
    if (inside(poly, x, z)) return 0;
    let best = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j].x, az = poly[j].z, bx = poly[i].x, bz = poly[i].z;
      const dx = bx - ax, dz = bz - az, L = dx * dx + dz * dz || 1;
      const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L));
      best = Math.min(best, Math.hypot(x - (ax + t * dx), z - (az + t * dz)));
    }
    return best;
  },
  /** Fica só com as âncoras que se alcançam de dentro da zona de jogo. A porta fica sempre. */
  filter(anchors) {
    const sc = document.querySelector('a-scene'), pb = sc.components['play-bounds'];
    const poly = pb && pb.poly;
    const c = new THREE.Vector3(); sc.camera.getWorldPosition(c);
    const keep = (lim) => anchors.filter((a) => {
      if (a.kind === 'door') return true;
      if (poly) return this.outside(poly, a.pos.x, a.pos.z) <= lim;
      return Math.hypot(a.pos.x - c.x, a.pos.z - c.z) <= lim + 2.5;     // círculo à volta do jogador
    });
    const enough = (l) => l.filter((a) => a.kind !== 'door').length >= 8;
    let out = keep(0.5);
    if (!enough(out)) out = keep(1.5);                 // sala apertada: alarga um pouco
    if (!enough(out)) out = anchors;                   // não ficar sem pistas
    DR.state.boundsInfo = (poly ? 'boundary do Quest' : 'círculo de 3 m') + ': ' + out.length + ' de ' + anchors.length + ' pontos';
    return out;
  },
};
