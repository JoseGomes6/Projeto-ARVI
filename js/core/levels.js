/* THE DARK ROOM — progressão e lógica dos três níveis.
 * Cada nível pede ao Layout superfícies (dispersas pela sala), pendura aí as pistas escondidas
 * e uma estação (teclado / mesa de montagem / altar). A conclusão de um nível desbloqueia o seguinte. */
(function () {
  const U = DR.util, S = DR.story;
  let layout = null, levelEls = [], door = null, stationEl = null, ending = false, graffitiEls = [];
  let guideTimer = null, lastProgress = 0, lastHint = -1e9, nextTick = 0;

  const track = (el) => { levelEls.push(el); return el; };
  const isHoriz = (s) => Math.abs(s.normal.y) > 0.6;

  /* ---------------------------------------------------------------- */
  const builders = {
    1() {
      const code = [];
      for (let i = 0; i < 4; i++) code.push(U.randInt(0, 9));
      if (code.every((c) => c === code[0])) code[3] = (code[0] + 3) % 10;
      DR.state.code = code;
      DR.state.codeFound = [null, null, null, null];

      // parede, mesa, perto da porta e chão ou teto: 4 locais bem afastados, cada um sobre uma superfície
      const spots = [
        layout.pick(1, { kinds: ['wall'] })[0],
        layout.pick(1, { kinds: ['table', 'object'] })[0],
        layout.nearDoor(),
        layout.pick(1, { kinds: Math.random() < 0.5 ? ['ceiling', 'floor'] : ['floor', 'ceiling'] })[0],
      ].filter(Boolean);
      // tem de haver sempre os 4 números na sala: se faltar um tipo de superfície, usa outra qualquer
      while (spots.length < 4) { const x = layout.pick(1, { minDist: 0.5 })[0]; if (!x) break; spots.push(x); }
      const order = U.shuffle([0, 1, 2, 3]);
      spots.forEach((s, i) => {
        const pos = order[i];
        track(DR.props.clue(s, { key: 'digit:' + code[pos] + ':' + (pos + 1), size: 0.55, id: 'digit' + pos, group: 'digit', pos, value: code[pos] }));
      });
      // o teclado fica na parede, ao lado da porta (as teclas são os próprios botões, sem ecrã novo)
      stationEl = track(DR.props.wallKeypad(layout.door, { onSolved: () => DR.levels.complete(1) }));
    },

    2() {
      DR.state.piecesCollected = [];
      // símbolo certo de cada um dos 4 cubos (aleatório em cada partida)
      const all = DR.textures.SYMBOLS;
      const solution = U.shuffle(all).slice(0, 4);
      DR.state.puzzleSolution = solution;
      // cada cubo tem 4 faces diferentes (uma delas é a certa) e começa rodado ao acaso, nunca já resolvido
      let faces, rots;
      do {
        faces = solution.map((sym) => U.shuffle([sym].concat(U.shuffle(all.filter((x) => x !== sym)).slice(0, 3))));
        rots = solution.map(() => U.randInt(0, 3));
      } while (solution.every((sym, i) => faces[i][(4 - rots[i]) % 4] === sym));

      layout.pick(4, { minDist: 1.5 }).forEach((s, i) => {
        const el = DR.props.clue(s, { key: 'frag:' + solution[i] + ':' + (i + 1), size: 0.34, id: 'piece' + i, group: 'piece', idx: i, interact: 'Recolher fragmento' });
        el.addEventListener('interact', () => collectPiece(el));
        track(el);
      });
      // os cubos ficam pousados numa superfície ao acaso: de preferência uma mesa ou um móvel; senão o chão ou uma parede
      let spot = layout.pick(1, { kinds: ['table', 'object'], minDist: 1.2 })[0];
      if (!spot || (spot.kind !== 'table' && spot.kind !== 'object')) spot = spot && spot.kind === 'floor' ? spot : (layout.pick(1, { kinds: ['floor'], minDist: 1.2 })[0] || spot);
      if (spot && spot.kind === 'wall') { spot = Object.assign({}, spot, { pos: spot.pos.clone() }); spot.pos.y = 1.05; }   // parede: prateleira à altura da cintura
      if (spot && spot.kind === 'ceiling') spot = Object.assign({}, spot, { kind: 'floor', pos: new THREE.Vector3(spot.pos.x, 0, spot.pos.z), normal: new THREE.Vector3(0, 1, 0) });   // nunca no teto
      stationEl = track(DR.props.cubePuzzle(spot, { solution, faces, rots, onSolved: () => DR.levels.complete(2) }));
    },

    3() {
      const all = U.shuffle(DR.textures.SYMBOLS);
      const seq = all.slice(0, 4), decoy = all[4];
      DR.state.sequence = seq;
      DR.state.symbolsFound = [];
      DR.state.relationsFound = [];
      const plaques = U.shuffle(seq.concat([decoy]));
      layout.pick(5, { minDist: 1.3 }).forEach((s, i) => {
        track(DR.props.clue(s, { key: 'sym:' + plaques[i], size: 0.42, id: 'sym-' + plaques[i], group: 'symbol', sym: plaques[i] }));
      });
      // setas: seq[i] -> seq[i+1]
      layout.pick(3, { minDist: 1.3 }).forEach((s, i) => {
        track(DR.props.clue(s, { key: 'rel:' + seq[i] + ':' + seq[i + 1], size: 0.6, id: 'rel' + i, group: 'relation', a: seq[i], b: seq[i + 1] }));
      });
      // o altar fica na parede, ao lado da porta: escolhem-se os símbolos no próprio altar (sem ecrã novo)
      stationEl = track(DR.props.altar(DR.props.doorSpot(layout.door, 0.9, 1.2), { onSolved: () => DR.levels.complete(3) }));
    },
  };

  function collectPiece(el) {
    const info = el.clueInfo, hc = el.components['hidden-clue'];
    if (hc) hc.forceFound();
    if (!DR.state.piecesCollected.includes(info.idx)) DR.state.piecesCollected.push(info.idx);
    DR.audio.collect();
    DR.ui.toast('Fragmento ' + DR.state.piecesCollected.length + ' / 4 recolhido');
    el.setAttribute('interactable', 'enabled', false);
    el.removeAttribute('hidden-clue');
    el.object3D.visible = false;
    DR.ui.updateHud();
  }

  /* ---------------------------------------------------------------- */
  function onClue(e) {
    const st = DR.state, lv = st.level, info = e.el.clueInfo;
    if (!info || st.phase !== 'playing') return;
    lastProgress = performance.now();
    st.levelClues[lv]++;
    if (info.group === 'digit') st.codeFound[info.pos] = info.value;
    else if (info.group === 'symbol') { if (!st.symbolsFound.includes(info.sym)) st.symbolsFound.push(info.sym); }
    else if (info.group === 'relation') st.relationsFound.push({ a: info.a, b: info.b });
    // o telemóvel guarda sozinho a pista (cada número na sua posição)
    DR.haptic('both', 0.9, 160); setTimeout(() => DR.haptic('right', 0.6, 90), 230);     // vibração: encontraste uma pista
    if (info.group === 'digit') st.notes.push({ level: lv, kind: 'digit', value: info.value, dots: info.pos + 1 });
    else if (info.group === 'piece') st.notes.push({ level: lv, kind: 'fragment', sym: st.puzzleSolution[info.idx], dots: info.idx + 1 });
    else if (info.group === 'symbol') st.notes.push({ level: lv, kind: 'symbol', sym: info.sym });
    else if (info.group === 'relation') st.notes.push({ level: lv, kind: 'relation', a: info.a, b: info.b });
    DR.audio.found();
    DR.ui.flash('red', 90);
    DR.ui.updateHud();
    const lines = S.levels[lv].clues;
    DR.ui.say(lines[Math.min(st.levelClues[lv] - 1, lines.length - 1)]);
  }

  /* ---------------- dicas e sinal de proximidade ---------------- */
  const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), fwd = new THREE.Vector3();

  /** Pistas ainda por descobrir (ou por recolher) no nível atual. */
  function pending() {
    return levelEls.filter((e) => {
      const hc = e.components && e.components['hidden-clue'];
      return hc && !hc.found;
    });
  }

  function describeDirection(el, cam) {
    el.object3D.getWorldPosition(v1);
    cam.getWorldPosition(v2);
    cam.getWorldDirection(fwd);
    const dx = v1.x - v2.x, dz = v1.z - v2.z;
    const dist = Math.hypot(dx, dz);
    const ang = Math.atan2(dx, -dz) - Math.atan2(fwd.x, -fwd.z);   // + = direita
    let a = Math.atan2(Math.sin(ang), Math.cos(ang));
    const side = Math.abs(a) < 0.6 ? 'à tua frente' : Math.abs(a) > 2.4 ? 'atrás de ti' : a > 0 ? 'à tua direita' : 'à tua esquerda';
    const dy = v1.y - v2.y;
    const level = dy > 0.7 ? ', mais acima' : dy < -0.9 ? ', perto do chão' : '';
    const far = dist > 4 ? ' e longe' : dist < 2 ? ' e perto' : '';
    return 'Experimenta olhar ' + side + level + far + '.';
  }

  function giveHint(auto) {
    const st = DR.state;
    if (st.phase !== 'playing' || st.modal) return;
    const now = performance.now();
    if (!auto && now - lastHint < 15000) { DR.ui.toast('Espera um pouco para outra dica.', 1500); return; }
    const cam = document.getElementById('scene').camera;
    const left = pending();
    let text;
    if (left.length) {
      cam.getWorldPosition(v2);
      left.sort((a, b) => {
        a.object3D.getWorldPosition(v1); const da = v1.distanceTo(v2);
        b.object3D.getWorldPosition(v1); return da - v1.distanceTo(v2);
      });
      text = describeDirection(left[0], cam);
    } else if (stationEl) text = 'Já tens o que precisas. Procura ' + (st.level === 1 ? 'o teclado, ao lado da porta' : st.level === 2 ? 'o puzzle dos cubos (está pousado numa mesa ou noutra superfície)' : 'o altar, ao lado da porta') + '.';
    else return;
    lastHint = now;
    DR.audio.hint();
    DR.ui.say(text, { journal: false });
  }

  function guideLoop() {
    const st = DR.state;
    if (st.phase !== 'playing') return;
    const sc = document.getElementById('scene'), cam = sc.camera;
    cam.getWorldPosition(v2); cam.getWorldDirection(fwd);
    DR.audio.setListener(v2, fwd);
    if (st.modal) return;
    const now = performance.now();
    // sinal de proximidade: "pi" de detetor, vindo da direção da pista mais próxima; mais rápido e mais agudo
    // quanto mais perto; ao alcance da lanterna (2,5 m) o comando também dá um toque leve a cada pi
    const left = pending();
    let best = null, bd = Infinity;
    left.forEach((e) => { e.object3D.getWorldPosition(v1); const d = v1.distanceTo(v2); if (d < bd) { bd = d; best = e; } });
    if (best && bd < 6 && now > nextTick) {
      best.object3D.getWorldPosition(v1);
      const near = Math.max(0, Math.min(1, 1 - (bd - 0.5) / 5.5));
      DR.audio.beep(v1.clone(), near);
      if (bd < 2.5) DR.haptic('right', 0.12 + 0.25 * near, 18);
      nextTick = now + Math.max(140, Math.min(1500, 140 + (bd - 0.5) * 260));
    }
    // dica automática se ficares muito tempo sem progresso
    if (now - lastProgress > 80000 && now - lastHint > 60000) giveHint(true);
  }

  DR.bus.on('hint', () => giveHint(false));

  /** Instruções do nível escritas na parede ao lado da porta, do lado oposto à estação (teclado/cubos/altar). */
  function placeSign(n) {
    const d = layout.door, n0 = new THREE.Vector3(d.normal.x, 0, d.normal.z).normalize(), tangent = new THREE.Vector3(-n0.z, 0, n0.x);
    const st = DR.props.doorSpot(d, n === 3 ? 0.9 : 0.85, 1.2);
    const side = Math.sign(st.pos.clone().sub(d.pos).dot(tangent)) || 1;
    const solids = document.querySelector('a-scene').systems['dr-interaction'].solids;
    let spot = DR.props.doorSpot(d, -side * 1.5, 1.45, true);
    if (solids.length && !spot.snapped) spot = DR.props.doorSpot(d, side * 2.25, 1.45, true);   // sem parede desse lado: depois da estação
    return track(DR.props.wallSign(spot, n));
  }

  /** Graffiti assustadores espalhados pelas paredes (ficam o jogo todo). Longe da porta e afastados entre si. */
  function buildGraffiti() {
    graffitiEls.forEach((e) => DR.props.remove(e)); graffitiEls = [];
    const d = layout.door, chosen = [];
    const walls = U.shuffle(layout.surfaces.filter((s) => s.kind === 'wall' && s.pos.y > 0.9 && s.pos.y < 2.2 && s.pos.distanceTo(d.pos) > 2.2));
    for (const w of walls) {
      if (chosen.length >= 7) break;
      if (chosen.some((c) => c.pos.distanceTo(w.pos) < 1.5)) continue;
      chosen.push(w);
    }
    const order = U.shuffle([...Array(DR.graffiti.COUNT).keys()]);
    chosen.forEach((w, i) => graffitiEls.push(DR.props.graffitiTag(w, order[i % order.length])));
  }

  /** Ecrã branco (luz do outro lado da porta) com o título do nível seguinte. Preso à câmara e desenhado por cima
   *  de tudo, por isso funciona igual no computador, em RV e em RM. */
  function whiteout() {
    const cam = document.querySelector('a-scene').camera;
    const sm = new THREE.MeshBasicMaterial({ color: 0xbfb7aa, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false });   // luz quente e suave, não branco puro
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(0.5, 24, 16), sm);
    sphere.renderOrder = 10020;
    const c = document.createElement('canvas'); c.width = 1024; c.height = 300;
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const pm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.6 * 300 / 1024), pm);
    plane.position.set(0, 0, -1.4); plane.renderOrder = 10021;          // longe e pequeno: não vem para cima da cara
    cam.add(sphere); cam.add(plane);
    // temporizador normal (não requestAnimationFrame): dentro dos óculos o browser pára o requestAnimationFrame da página
    const tween = (mat, a, b, ms) => new Promise((res) => {
      const t0 = performance.now();
      const id = setInterval(() => {
        const k = Math.min(1, (performance.now() - t0) / ms);
        mat.opacity = a + (b - a) * k * k * (3 - 2 * k);
        if (k >= 1) { clearInterval(id); res(); }
      }, 16);
    });
    return {
      fade: (a, b, ms) => tween(sm, a * 0.92, b * 0.92, ms),
      fadeTitle: (a, b, ms) => tween(pm, a, b, ms),
      title(t, sub) {
        const g = c.getContext('2d'); g.clearRect(0, 0, 1024, 300);
        const parts = t.split(' · ');
        g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillStyle = '#b3121a'; g.font = '700 46px Arial'; g.fillText((parts[0] || '').toUpperCase(), 512, 70);
        g.fillStyle = '#111'; g.font = '700 96px Georgia'; g.fillText(parts[1] || t, 512, 160);
        g.fillStyle = '#444'; g.font = 'italic 38px Georgia'; g.fillText(sub || '', 512, 250);
        tex.needsUpdate = true;
      },
      dispose() { cam.remove(sphere); cam.remove(plane); sm.dispose(); pm.dispose(); tex.dispose(); },
    };
  }

  DR.levels = {
    begin(l) {
      layout = l;
      DR.world = DR.world || {};
      DR.world.layout = l;
      ending = false;
      DR.state.reset();
      DR.state.phase = 'playing';
      DR.state.startedAt = performance.now();
      DR.ui.enterGameUI();
      DR.bus.off('clue-found', onClue);
      DR.bus.on('clue-found', onClue);
      // a porta existe desde o início (fechada, só visível quando iluminada)
      door = DR.props.door(l.door);
      DR.graffiti.ready().then(() => { if (DR.state.phase === 'playing') buildGraffiti(); });
      DR.ui.say(S.intro);
      if (DR.ui.isHeadset()) DR.ui.say('O comando direito é a lanterna. Aponta a luz e carrega no gatilho para usar. Olha para o telemóvel na mão esquerda para ver as pistas que já encontraste.', { journal: false });
      this.start(1);
    },

    async start(n) {
      const st = DR.state;
      st.level = n; st.modal = false;
      layout.resetUsed();
      lastProgress = performance.now(); lastHint = -1e9;
      clearInterval(guideTimer); guideTimer = setInterval(guideLoop, 180);
      levelEls.forEach((e) => DR.props.remove(e)); levelEls = [];
      builders[n]();
      DR.ui.updateHud();
      DR.bus.emit('level-started', n);
      // instruções do nível: escritas na parede, ao lado da porta
      placeSign(n);
      if (n > 1) DR.bus.emit('torch-flicker', { ms: 900 });
      setTimeout(() => { if (DR.state.level === n && DR.state.phase === 'playing') DR.ui.toast('Lê o que está escrito na parede, ao lado da porta.', 5000); }, n > 1 ? 3800 : 2500);
    },

    async complete(n) {
      const st = DR.state;
      if (ending) return;
      st.modal = false;
      DR.audio.unlock();
      if (n < DR.config.maxLevel) {
        // passagem de nível bem visível: a porta abre-se, a luz branca do outro lado enche tudo, aparece o nome
        // do nível seguinte e a sala volta (com a porta outra vez fechada)
        ending = true;
        clearInterval(guideTimer);
        DR.ui.say(S.levels[n].outro);
        DR.audio.door();
        DR.haptic('both', 0.7, 500);
        const dc = door && door.components['door-prop'];
        if (dc) dc.open();
        await U.sleep(2200);
        let fx = null;
        try {
          fx = whiteout();
          await fx.fade(0, 1, 1100);
          const next = S.levels[n + 1];
          fx.title(next.title, next.sub);
          await fx.fadeTitle(0, 1, 500);
        } catch (e) { DR.reportError('passagem de nível', e); }
        // por trás do branco: porta fechada de novo e o nível seguinte montado (acontece sempre)
        try { if (door) DR.props.remove(door); door = DR.props.door(layout.door); } catch (e) { DR.reportError('porta', e); }
        ending = false;
        this.start(n + 1);
        try {
          await U.sleep(2000);
          if (fx) { await fx.fadeTitle(1, 0, 400); await fx.fade(1, 0, 1100); }
        } catch (e) { DR.reportError('passagem de nível', e); }
        if (fx) fx.dispose();
        return;
      }
      // final: a porta abre, a luz branca enche tudo e aparece o ecrã do fim (à parte, com a sala escondida)
      ending = true;
      clearInterval(guideTimer);
      DR.ui.say(S.levels[n].outro);
      DR.audio.door();
      DR.haptic('both', 0.8, 700);
      const dc = door && door.components['door-prop'];
      if (dc) dc.open();
      await U.sleep(2600);
      let fx = null;
      try {
        fx = whiteout();
        await fx.fade(0, 1, 1300);
        fx.title('Fim · Escapaste', 'Tu és o Sujeito 17.');
        await fx.fadeTitle(0, 1, 600);
        await U.sleep(2600);
      } catch (e) { DR.reportError('fim do jogo', e); }
      st.phase = 'ended';
      DR.audio.stopAmbience();
      DR.ui.clearSay();
      const secs = (performance.now() - st.startedAt) / 1000;
      DR.ui.endScreen(secs);
      if (DR.ui.isHeadset()) DR.panels.finish(secs);
      else DR.ui.say(S.ending, { journal: false });
      DR.bus.emit('hud-changed', null);
      try { if (fx) { await fx.fadeTitle(1, 0, 400); await fx.fade(1, 0, 1000); fx.dispose(); } } catch (e) { /* nada */ }
    },

    /** Jogar outra vez sem sair dos óculos: a mesma sala, novos números e pistas, a começar no nível 1. */
    restart() {
      DR.panels.close();
      this.cleanup();
      DR.audio.startAmbience();
      this.begin(layout);
    },

    hintNow: () => giveHint(false),

    cleanup() {
      clearInterval(guideTimer);
      DR.panels.close();
      levelEls.forEach((e) => DR.props.remove(e)); levelEls = [];
      if (door) DR.props.remove(door);
      door = null;
      graffitiEls.forEach((e) => DR.props.remove(e)); graffitiEls = [];
      DR.ui.clearSay();
    },
  };
})();
