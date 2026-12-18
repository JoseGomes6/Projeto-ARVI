/* THE DARK ROOM — painéis 3D interativos (teclado e altar de símbolos).
 * Abrem à frente do jogador, são apontados com a lanterna/cabeça/controlador e ativados
 * com o mesmo botão de ação do resto do jogo. Nada de ecrãs 2D de perguntas e respostas:
 * são objetos no espaço que o jogador usa depois de os ter encontrado no escuro. */
(function () {
  const U = DR.util;
  let current = null;

  function el(parent, attrs) {
    const e = document.createElement('a-entity');
    Object.keys(attrs).forEach((k) => e.setAttribute(k, attrs[k]));
    parent.appendChild(e);
    return e;
  }
  function label(parent, x, y, w, h, text, extra) {
    return el(parent, { position: `${x} ${y} 0.002`, 'ui-button': Object.assign({ w, h, label: text, static: true, bg: '#0a0a0b', line: '#2c2a29' }, extra || {}) });
  }
  function button(parent, x, y, w, h, props, name, onPress) {
    const b = el(parent, {
      position: `${x} ${y} 0.01`,
      'ui-button': Object.assign({ w, h, depth: 0.028 }, props),       // botões 3D, com volume
      interactable: { label: name || 'Selecionar', modal: true },
    });
    b.addEventListener('interact', onPress);
    return b;
  }
  const set = (e, k, v) => e.setAttribute('ui-button', k, v);

  /* ---------- PAUSA (menu do X): o jogo pára e só se vê o menu ---------- */
  let backdrop = null, pausedAt = 0;
  function startPause() {
    const st = DR.state;
    if (st.paused) return;
    st.paused = true; pausedAt = performance.now();
    const sc = document.querySelector('a-scene');
    if (!backdrop) {
      backdrop = new THREE.Mesh(new THREE.SphereGeometry(4, 32, 16), new THREE.MeshBasicMaterial({ color: 0x060608, side: THREE.BackSide, transparent: true, opacity: 0.985, depthTest: false, depthWrite: false, toneMapped: false }));
      backdrop.renderOrder = 10008;                 // por cima da sala, do véu, da lanterna e do telemóvel; por baixo do menu
    }
    sc.camera.getWorldPosition(backdrop.position);
    sc.object3D.add(backdrop);
    // a sala, o telemóvel e a lanterna escondem-se (estão mais perto e tapariam os botões)
    ['world', 'room', 'phone', 'torch'].forEach((id) => { const e = document.getElementById(id); if (e) e.object3D.visible = false; });
    DR.bus.emit('paused', true);
  }
  function endPause() {
    const st = DR.state;
    if (!st.paused) return;
    st.paused = false;
    st.startedAt += performance.now() - pausedAt;    // o tempo em pausa não conta
    if (backdrop && backdrop.parent) backdrop.parent.remove(backdrop);
    ['world', 'room', 'phone', 'torch'].forEach((id) => { const e = document.getElementById(id); if (e) e.object3D.visible = true; });
    DR.bus.emit('paused', false);
  }

  function openRoot(w, h, title, onClose, opts) {
    opts = opts || {};
    DR.panels.close(true);
    if (opts.pause) startPause(); else endPause();
    const sc = document.querySelector('a-scene'), cam = sc.camera;
    const o = new THREE.Vector3(), f = new THREE.Vector3();
    cam.getWorldPosition(o); cam.getWorldDirection(f); f.y = 0; f.normalize();
    const root = document.createElement('a-entity');
    const full = new THREE.Vector3(); cam.getWorldDirection(full);
    const p = o.clone().addScaledVector(f, 0.95); p.y = o.y + THREE.MathUtils.clamp(full.y * 0.95, -0.3, 0.3) - 0.08;
    root.setAttribute('position', `${p.x} ${p.y} ${p.z}`);
    const dir = o.clone().sub(p), pitch = -Math.asin(dir.y / dir.length());
    root.setAttribute('rotation', `${THREE.MathUtils.radToDeg(pitch)} ${THREE.MathUtils.radToDeg(Math.atan2(dir.x, dir.z))} 0`);
    root.setAttribute('scale', '1.25 1.25 1.25');               // nos óculos, letra e alvos grandes
    root.setAttribute('above-veil', opts.pause ? 'order: 10010' : '');   // vê-se às escuras (e, em pausa, por cima do fundo)
    // em pausa a sala (#world) fica escondida: o menu vai para a cena
    (opts.pause ? document.querySelector('a-scene') : document.getElementById('world')).appendChild(root);
    if (opts.bare) {
      // só os botões a flutuar, com o título grande por cima (sem placa por trás)
      label(root, 0, h / 2 - 0.03, w, 0.1, title, { size: 0.78, fg: '#e6dcd2', bg: 'transparent', line: 'transparent' });
    } else {
      el(root, { position: '0 0 -0.004', 'ui-button': { w, h, static: true, bg: '#08080a', line: '#7d1218' } });
      label(root, -0.07, h / 2 - 0.05, w - 0.3, 0.07, title, { size: 0.6, fg: '#e6dcd2', bg: '#08080a', line: '#08080a', align: 'left' });
      if (!opts.noClose) button(root, w / 2 - 0.1, h / 2 - 0.05, 0.16, 0.065, { label: 'Fechar  B', size: 0.42 }, 'Fechar', () => DR.panels.close());
    }
    DR.state.modal = true;
    DR.audio.click();
    current = { root, onClose, cleanup: [] };
    return root;
  }

  function textBox(root, y, h, text, w) {
    return el(root, { position: `0 ${y} 0.004`, 'ui-button': { w: w || 0.56, h, label: text, wrap: true, fontpx: 24, static: true, bg: '#050506', fg: '#d2cdc6', line: '#2b2a28' } });
  }

  DR.panels = {
    isOpen: () => !!current,
    close(keepPause) {
      if (!keepPause) endPause();
      if (!current) return;
      const c = current; current = null;
      c.cleanup.forEach((f) => f());
      DR.props.remove(c.root);
      DR.state.modal = false;
      DR.ui.prompt(null);
      if (c.onClose) c.onClose();
    },

    /* ---------------- menu 3D (headset): os botões do ecrã 2D ---------------- */
    menu() {
      const root = openRoot(0.7, 0.62, 'PAUSA', null, { bare: true, pause: true });
      const torch = () => document.querySelector('a-scene').systems.torch.comp;
      const som = () => (DR.audio.isMuted() ? 'Som: desligado' : 'Som: ligado');
      const luz = () => (torch() && !torch().on ? 'Lanterna: desligada' : 'Lanterna: ligada');
      const W = 0.32, H = 0.09, X = 0.17;
      // grelha 2 x 2 e, por baixo, o botão largo para voltar ao jogo
      button(root, -X, 0.15, W, H, { label: 'Dica', size: 0.4 }, 'Pedir uma dica', () => { DR.panels.close(); setTimeout(() => DR.bus.emit('hint'), 60); });
      const bs = button(root, X, 0.15, W, H, { label: som(), size: 0.36 }, 'Ligar ou desligar o som', () => { DR.audio.toggleMute(); set(bs, 'label', som()); });
      const bl = button(root, -X, 0.035, W, H, { label: luz(), size: 0.34 }, 'Ligar ou desligar a lanterna', () => { DR.bus.emit('torch-toggle'); setTimeout(() => set(bl, 'label', luz()), 30); });
      button(root, X, 0.035, W, H, { label: 'Como jogar', size: 0.4 }, 'Ver os gestos e os botões', () => DR.panels.controls());
      // testar o som: toca um acorde (o gesto do gatilho também volta a ligar o áudio) e mostra o estado
      const audioState = () => ({ running: 'a funcionar', suspended: 'suspenso', interrupted: 'interrompido', closed: 'fechado', none: 'ainda não iniciado' }[DR.audio.state()] || DR.audio.state());
      let lv = null;
      button(root, 0, -0.1, 0.5, 0.085, { label: 'Testar som', size: 0.4 }, 'Testar o som', () => {
        DR.audio.wake();
        if (DR.audio.isMuted()) { DR.audio.toggleMute(); set(bs, 'label', som()); }
        setTimeout(() => { DR.audio.found(); set(lv, 'label', 'versão ' + DR.VERSION + ' · áudio: ' + audioState()); }, 80);
      });
      button(root, 0, -0.215, 0.4, 0.095, { label: 'Continuar o jogo', size: 0.36, line: '#b3121a' }, 'Continuar o jogo', () => DR.panels.close());
      label(root, 0, -0.305, 0.6, 0.045, 'Aponta e carrega no gatilho · B fecha', { size: 0.55, fg: '#8d8882', bg: 'transparent', line: 'transparent' });
      lv = label(root, 0, -0.35, 0.6, 0.035, 'versão ' + DR.VERSION + ' · áudio: ' + audioState(), { size: 0.55, fg: '#55524e', bg: 'transparent', line: 'transparent' });
    },

    controls() {
      const root = openRoot(0.72, 0.7, 'Como jogar', null, { pause: true });
      textBox(root, 0.0, 0.5, [
        'Lanterna: aponta o comando direito',
        'Usar: aponta a luz e carrega no gatilho',
        'Pistas encontradas: olha para o telemóvel',
        '   na mão esquerda (o ecrã mostra-as)',
        'Dica: A        Fechar: B        Menu: X',
        'Ligar/desligar a lanterna: grip',
        'Só em RV: stick esquerdo anda, direito roda',
      ].join('\n'), 0.66);
      button(root, 0, -0.29, 0.3, 0.075, { label: 'Voltar', size: 0.45 }, 'Voltar ao menu', () => DR.panels.menu());
    },

    /** Introdução de cada nível: o que procurar, como e onde usar. Fecha com o botão Começar (ou B). */
    intro(n) {
      const S = DR.story.levels[n];
      if (!S || !S.howto) return;
      const parts = S.title.split(' · ');
      const root = openRoot(0.78, 0.66, parts[1] || S.title, null);
      label(root, -0.17, 0.33 - 0.09, 0.4, 0.04, (parts[0] || '').toUpperCase(), { size: 0.7, fg: '#b3121a', bg: '#08080a', line: '#08080a', align: 'left' });
      textBox(root, 0.0, 0.4, S.howto.map((l) => '• ' + l).join('\n'), 0.72);
      button(root, 0, -0.26, 0.34, 0.085, { label: 'Começar', size: 0.42, line: '#b3121a' }, 'Começar o nível', () => DR.panels.close());
    },

    /** Fim de jogo dentro do headset (o ecrã 2D não se vê). */
    finish(secs) {
      // ecrã do fim à parte (fundo escuro, sala escondida), sem botão de fechar
      const root = openRoot(0.82, 0.7, 'Escapaste', null, { pause: true, noClose: true });
      current.locked = true;
      const st = DR.state, m = Math.floor((secs || 0) / 60), s = Math.round((secs || 0) % 60);
      textBox(root, 0.08, 0.36, DR.story.ending.join(' ') + '\n\nTempo: ' + m + ' min ' + String(s).padStart(2, '0') + ' s\nPistas: ' + st.foundTotal() + ' de ' + st.totalClues(), 0.74);
      button(root, -0.19, -0.23, 0.34, 0.095, { label: 'Jogar outra vez', size: 0.36, line: '#b3121a' }, 'Jogar outra vez', () => DR.levels.restart());
      button(root, 0.19, -0.23, 0.34, 0.095, { label: 'Sair dos óculos', size: 0.36 }, 'Sair dos óculos', () => { const sc = document.getElementById('scene'); try { DR.panels.close(); sc.exitVR(); } catch (e) { location.reload(); } });
    },

    /* ---------------- NÍVEL 1: teclado ---------------- */
    keypad(onSolved) {
      const root = openRoot(0.46, 0.76, 'Fechadura', null);
      let code = '', locked = false;
      const disp = el(root, { position: '0 0.25 0.004', 'ui-button': { w: 0.38, h: 0.1, label: '_ _ _ _', size: 0.62, static: true, bg: '#050808', fg: '#d6cbc0', line: '#3a1114' } });
      const show = (txt, color) => {
        const t = txt != null ? txt : (code.split('').concat(['_', '_', '_', '_']).slice(0, 4).join(' '));
        set(disp, 'label', t); set(disp, 'flash', color || '');
      };
      const press = (d) => {
        if (locked) return;
        if (d === 'C') code = '';
        else if (d === 'OK') return submit();
        else if (code.length < 4) code += d;
        DR.audio.key(); show();
      };
      const submit = () => {
        if (locked) return;
        if (code.length < 4) { DR.audio.error(); return; }
        locked = true;
        if (code === DR.state.code.join('')) {
          show('ABERTO', '#0d3a1c'); DR.audio.unlock();
          setTimeout(() => { DR.panels.close(); onSolved(); }, 1100);
        } else {
          show('ERRO', '#4a0d12'); DR.audio.error(); DR.ui.flash('red', 160);
          DR.bus.emit('torch-flicker', { ms: 500 });
          setTimeout(() => { code = ''; locked = false; show(); }, 1100);
        }
      };
      const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', 'OK'];
      keys.forEach((k, i) => {
        const x = (i % 3 - 1) * 0.125, y = 0.11 - Math.floor(i / 3) * 0.125;
        button(root, x, y, 0.11, 0.11, { label: k, size: k.length > 1 ? 0.36 : 0.55, line: k === 'OK' ? '#b3121a' : '#5a5652' }, 'Tecla ' + k, () => press(k));
      });
      const onKey = (e) => { if (/^\d$/.test(e.key)) press(e.key); else if (e.key === 'back') { code = code.slice(0, -1); show(); } else if (e.key === 'enter') submit(); };
      DR.bus.on('key', onKey);
      current.cleanup.push(() => DR.bus.off('key', onKey));
    },

    /* ---------------- NÍVEL 3: altar de símbolos ---------------- */
    symbols(onSolved) {
      const root = openRoot(0.78, 0.66, 'Altar', null);
      const seq = [];
      let locked = false;
      const slotEls = [];
      for (let i = 0; i < 4; i++) slotEls.push(el(root, { position: `${(i - 1.5) * 0.15} 0.2 0.004`, 'ui-button': { w: 0.13, h: 0.13, label: '_', static: true, bg: '#050808', size: 0.5, line: '#3a1114' } }));
      const show = (flash) => slotEls.forEach((b, i) => { set(b, 'img', seq[i] ? 'sym:' + seq[i] : ''); set(b, 'label', seq[i] ? '' : '_'); set(b, 'flash', flash || ''); });
      DR.textures.SYMBOLS.forEach((s, i) => {
        const x = (i % 3 - 1) * 0.2, y = 0.03 - Math.floor(i / 3) * 0.2;
        button(root, x, y, 0.17, 0.17, { img: 'sym:' + s }, DR.textures.SYMBOL_NAMES[s], () => {
          if (locked || seq.length >= 4 || seq.includes(s)) return;
          seq.push(s); DR.audio.key(); show();
        });
      });
      button(root, -0.16, -0.27, 0.22, 0.07, { label: 'APAGAR', size: 0.42 }, 'Apagar', () => { if (!locked) { seq.pop(); DR.audio.click(); show(); } });
      button(root, 0.16, -0.27, 0.22, 0.07, { label: 'CONFIRMAR', size: 0.42, line: '#b3121a' }, 'Confirmar sequência', () => {
        if (locked || seq.length < 4) return;
        locked = true;
        if (seq.every((s, i) => s === DR.state.sequence[i])) {
          show('#0d3a1c'); DR.audio.unlock();
          setTimeout(() => { DR.panels.close(); onSolved(); }, 1300);
        } else {
          show('#4a0d12'); DR.audio.error(); DR.audio.scare(); DR.ui.flash('red', 200);
          DR.bus.emit('torch-flicker', { ms: 900 });
          setTimeout(() => { seq.length = 0; locked = false; show(); }, 1200);
        }
      });
    },
  };

  DR.bus.on('cancel', () => { if (current && !current.locked) DR.panels.close(); });
})();
