/* THE DARK ROOM — arranque: menu, deteção de WebXR, escolha do modo e do espaço, início do jogo. */
(function () {
  const $ = (id) => document.getElementById(id);
  const scene = $('scene');
  const params = new URLSearchParams(location.search);
  DR.debugReveal = params.has('reveal');             // ?reveal => todas as pistas visíveis (debug)
  /* Modo de teste: mostra todas as pistas e põe uma baliza vermelha em cada uma (visível através de tudo). */
  DR.debug = {
    group: null,
    toggle() {
      DR.debugReveal = !DR.debugReveal;
      const world = document.getElementById('world').object3D;
      if (this.group) { world.remove(this.group); this.group = null; }
      if (DR.debugReveal) {
        this.group = new THREE.Group();
        const mat = new THREE.MeshBasicMaterial({ color: 0xff2a2a, depthTest: false, transparent: true, opacity: 0.9 });
        const p = new THREE.Vector3();
        let n = 0;
        document.querySelectorAll('#world > a-entity').forEach((el) => {
          if (!el.clueInfo) return;
          el.object3D.getWorldPosition(p);
          const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 12, 10), mat);
          b.position.copy(p); b.renderOrder = 9998;
          const line = new THREE.Mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.5, 6), mat);
          line.position.set(p.x, p.y + 0.27, p.z); line.renderOrder = 9998;
          this.group.add(b, line); n++;
        });
        world.add(this.group);
        DR.ui.toast('Modo de teste: ' + n + ' pistas visíveis (baliza vermelha). Carrega outra vez para esconder.', 3500);
      } else DR.ui.toast('Modo de teste desligado.', 1500);
    },
  };

  const sel = { mode: 'demo', space: 'auto' };      // mode: demo | vr | mr
  const xr = { ar: false, vr: false };

  /* ---------------- menu ---------------- */
  function refreshMenu() {
    document.querySelectorAll('.card').forEach((c) => {
      const on = c.dataset.mode === sel.mode;
      c.classList.toggle('selected', on); c.setAttribute('aria-checked', on);
    });
    const mr = sel.mode === 'mr';
    $('lbl-auto').textContent = mr ? 'Ler a sala' : 'Aleatório';
    $('lbl-manual').textContent = mr ? 'Marcar à mão' : 'Manual';
    $('opt-dims').hidden = mr;
    $('dim-random').parentElement.hidden = sel.space === 'manual';
    $('opt-mesh').hidden = !(mr && sel.space === 'auto');
    const hint = $('start-hint');
    hint.classList.remove('warn');
    if (sel.mode === 'vr' && !xr.vr) { hint.textContent = 'Realidade virtual indisponível neste dispositivo. Usa o modo no computador.'; hint.classList.add('warn'); }
    else if (mr && !xr.ar) { hint.textContent = 'Realidade mista indisponível neste dispositivo (precisa do Quest e de HTTPS).'; hint.classList.add('warn'); }
    else if (mr) {
      hint.textContent = sel.space === 'auto'
        ? 'Vais olhar à volta enquanto o Quest reconhece paredes, mesas e chão. Os números e símbolos aparecem espalhados pela tua sala.'
        : 'Marcas à mão, com o comando, as paredes e mesas onde queres as pistas.';
    } else if (sel.mode === 'vr') {
      hint.textContent = 'Uma sala virtual aleatória, com números e símbolos escondidos. O comando direito é a lanterna.';
    } else {
      hint.textContent = sel.space === 'manual'
        ? 'Define as dimensões da sala e marca onde queres as pistas.'
        : 'A sala é gerada de novo em cada partida. Clica no ecrã para controlar o rato.';
    }
  }

  async function probeXR() {
    try {
      if (navigator.xr) {
        xr.ar = await navigator.xr.isSessionSupported('immersive-ar').catch(() => false);
        xr.vr = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
      }
    } catch (e) { /* sem WebXR */ }
    $('vr-status').textContent = xr.vr ? 'Sala virtual aleatória, só com os óculos.' : 'Indisponível neste dispositivo.';
    $('mr-status').textContent = xr.ar ? 'Lê a tua sala real e espalha as pistas por ela.' : 'Indisponível neste dispositivo.';
    if (xr.ar && !xr.vr) { /* nada a fazer: Quest anuncia ambos */ }
    refreshMenu();
  }

  function setupMenu() {
    document.querySelectorAll('.card').forEach((c) => c.addEventListener('click', () => { sel.mode = c.dataset.mode; refreshMenu(); }));
    document.querySelectorAll('input[name=space]').forEach((r) => r.addEventListener('change', () => { sel.space = r.value; refreshMenu(); }));
    $('btn-start').addEventListener('click', startGame);
    $('btn-restart').addEventListener('click', () => location.reload());
    refreshMenu();
    probeXR();
  }

  /* ---------------- marcação do espaço ---------------- */
  function placingPhase(opts, headset) {
    return new Promise((resolve) => {
      const placer = scene.components['anchor-placer'];
      DR.state.phase = 'placing';
      DR.ui.hide('menu'); DR.ui.show('placing');
      if (DR.state.xrKind !== 'vr') DR.ui.show('crosshair');
      placer.start(opts).then((mode) => {
        const txt = opts.text ? opts.text : mode === 'hittest'
          ? 'Aponta para paredes, mesas e chão e toca (ou prime o gatilho) para marcar. Marca pelo menos 8 pontos, bem espalhados.'
          : opts.virtual
            ? 'Aponta para paredes, mesas e chão e marca com E ou clique. Podes concluir quando quiseres; o resto é gerado.'
            : 'Sem hit-test, a marcação usa o ponto para onde olhas. Marca paredes e mesas à tua volta e conclui quando quiseres.';
        DR.ui.placing(0, opts.min || 8, opts.single ? txt : txt + (headset ? ' Para concluir, botão A ou X.' : ' Para concluir, o botão ou a tecla H.'));
      });
      const finish = () => {
        cleanup();
        DR.ui.hide('placing');
        resolve(placer.stop());
      };
      const onHelp = () => finish();
      const onEnter = (e) => { if (e.key === 'enter') finish(); };
      const auto = setInterval(() => { if (headset && placer.anchors.length >= (opts.single ? 1 : 20)) finish(); }, 500);
      const cleanup = () => { clearInterval(auto); DR.bus.off('help', onHelp); DR.bus.off('key', onEnter); $('btn-finish').onclick = null; $('btn-undo').onclick = null; };
      $('btn-finish').onclick = finish;
      $('btn-undo').onclick = () => placer.undo();
      DR.bus.on('key', onEnter);
      // enquanto se marca, "ajuda" (H / botão A) conclui em vez de abrir o modal
      DR.bus.on('help', onHelp);
    });
  }

  /* ---------------- início ---------------- */
  async function startGame() {
    DR.audio.unlock();                       // tem de ser síncrono (gesto do utilizador)
    const st = DR.state;
    st.useMesh = $('use-mesh').checked;
    st.mode = sel.mode; st.space = sel.space;
    st.dims = {
      w: parseFloat($('dim-w').value) || 5.5, d: parseFloat($('dim-d').value) || 5, h: parseFloat($('dim-h').value) || 2.7,
    };
    st.dims.w = DR.util.clamp(st.dims.w, 3, 12); st.dims.d = DR.util.clamp(st.dims.d, 3, 12); st.dims.h = DR.util.clamp(st.dims.h, 2.2, 4);
    const randomize = sel.space === 'auto' && $('dim-random').checked;
    const builder = $('room').components['room-builder'];

    let kind = null;
    if (sel.mode === 'vr' || sel.mode === 'mr') {
      kind = sel.mode === 'mr' ? (xr.ar ? 'ar' : null) : (xr.vr ? 'vr' : null);
      if (!kind) { DR.ui.toast('WebXR indisponível. A iniciar no modo normal.', 3500); }
      else {
        try {
          if (kind === 'ar') await scene.enterAR(); else await scene.enterVR();
        } catch (e) {
          console.warn('Falha ao entrar em XR:', e);
          DR.ui.toast('Não foi possível iniciar a sessão XR. A iniciar no modo normal.', 3500);
          kind = null;
        }
      }
    }
    st.xrKind = kind;
    st.mode = kind ? 'xr' : 'demo';
    DR.audio.startAmbience();
    $('menu').classList.add('hidden');
    const headset = !!kind && !(scene.renderer.xr.getSession() && scene.renderer.xr.getSession().domOverlayState);

    let layout;
    if (kind === 'ar' && sel.space === 'auto') {
      // realidade mista: 1) lê os planos reais (dão referência e oclusão); 2) o jogador anda pela sala e
      // marca os pontos; 3) marca a porta. Os pontos marcados mandam; o que foi lido só completa.
      builder.clear();
      let scanned = [];
      if (headset) {
        DR.state.phase = 'placing'; DR.ui.hide('menu'); DR.ui.show('placing');
        const scanner = scene.components['plane-scanner'];
        const onEnd = () => scanner.done();
        DR.bus.on('help', onEnd);
        scanned = await scanner.start();
        DR.bus.off('help', onEnd);
        DR.ui.hide('placing');
      }
      // com a sala lida chega: nada de marcar com o gatilho. Só se a leitura falhar é que se marca à mão.
      let anchors;
      if (scanned.filter((a) => a.kind !== 'door').length >= 12) anchors = scanned;
      else {
        DR.ui.toast('A leitura da sala ficou curta. Marca à mão paredes e mesas.', 4000);
        const marked = await placingPhase({ virtual: false, min: 8,
          text: 'Anda pela sala e marca com o gatilho paredes, mesas e chão, bem espalhados (mínimo 8 pontos). A ou X concluem.' }, headset);
        if (marked.length >= 6) {
          const c = DR.layout.scatter(marked, scene.systems['dr-interaction'].solids);      // as pistas não nascem nos pontos marcados
          anchors = (c.length >= 10 ? c : c.concat(marked)).concat(scanned.filter((a) => a.kind === 'door'));
        } else anchors = marked.concat(scanned);
      }
      if (!anchors.some((a) => a.kind === 'door')) {
        // aponta para a porta verdadeira
        const d = await placingPhase({ virtual: false, single: true, min: 1,
          text: 'Aponta o comando para a porta da sala e carrega no gatilho para a marcar.' }, headset);
        if (d.length) {
          const a = d[0]; const n = new THREE.Vector3(a.normal.x, 0, a.normal.z);
          if (n.lengthSq() < 0.01) n.set(0, 0, 1);
          anchors.push({ pos: new THREE.Vector3(a.pos.x, Math.min(a.pos.y, 1.0), a.pos.z), normal: n.normalize(), kind: 'door' });
        }
      }
      layout = DR.layout.generate({ anchors, dims: st.dims, randomize: true, noFill: true });
    } else {
      layout = DR.layout.generate({ dims: st.dims, randomize });
      builder.build(layout, { visible: kind !== 'ar' });
      if (sel.space === 'manual') {
        if (kind === 'ar') builder.showGuide(layout, true);
        const anchors = await placingPhase({ virtual: kind !== 'ar', forceGaze: kind === 'ar' }, headset);
        layout.addAnchors(anchors);
        builder.showGuide(layout, false);
      }
    }
    DR.ui.hide('placing');
    if (kind === 'ar') { try { await scene.components['world-anchor'].begin(); } catch (e) { /* sem âncora */ } }
    DR.levels.begin(layout);
  }

  /* ecrã inicial: lanterna que segue o rato/dedo; sem interação, deriva sozinha */
  function initMenuLight() {
    const menu = $('menu');
    try {
      $('menu-wall').style.backgroundImage = 'url(' + DR.textures.surface('wall').image.toDataURL() + ')';
      $('menu-glyph').src = DR.textures.symbolCanvas('eye').toDataURL();
    } catch (e) { /* sem textura: o menu continua utilizável */ }
    if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) { menu.classList.add('lit-all'); return; }
    let tx = innerWidth * 0.5, ty = innerHeight * 0.3, x = tx, y = ty, last = performance.now() - 3000;
    const move = (e) => { tx = e.clientX; ty = e.clientY; last = performance.now(); };
    menu.addEventListener('pointermove', move);
    menu.addEventListener('pointerdown', move);
    let flick = 0;
    const frame = (t) => {
      if (menu.classList.contains('hidden')) return;
      if (t - last > 3500) {
        tx = innerWidth * (0.5 + 0.34 * Math.sin(t / 2600));
        ty = innerHeight * (0.5 + 0.32 * Math.sin(t / 1900 + 1));
      }
      x += (tx - x) * 0.14; y += (ty - y) * 0.14;
      if (flick <= 0 && Math.random() < 0.004) flick = 6;
      const f = flick > 0 ? (flick-- % 2 ? 0.72 : 1) : 1 + 0.025 * Math.sin(t / 130);
      menu.style.setProperty('--mx', x + 'px');
      menu.style.setProperty('--my', y + 'px');
      menu.style.setProperty('--r', Math.round(Math.min(innerWidth, innerHeight) * 0.3 * f + 90) + 'px');
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  function ready() {
    initMenuLight();
    DR.ui.init();
    DR.book.init();
    DR.input.init(scene);
    setupMenu();
    if (params.has('autostart')) startGame();
  }

  if (scene.hasLoaded) ready(); else scene.addEventListener('loaded', ready);
  window.addEventListener('keydown', (e) => { if (e.code === 'KeyH' && DR.state.phase === 'menu') e.preventDefault(); });
})();
