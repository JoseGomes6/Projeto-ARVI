/* THE DARK ROOM — interface DOM (menus, HUD, legendas, cartões de título) */
(function () {
  const DR = window.DR;
  const $ = (id) => document.getElementById(id);
  let subTimer = null, subQueue = [], subBusy = false, typeTimer = null;

  DR.ui = {
    $,

    init() {
      document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => $(b.dataset.close).classList.add('hidden')));
      $('btn-help').addEventListener('click', () => this.toggleModal('modal-help'));
      $('btn-hint').addEventListener('click', () => DR.bus.emit('hint'));
      const snd = () => { $('btn-sound').textContent = DR.audio.isMuted() ? 'Mudo' : 'Som'; };
      $('btn-sound').addEventListener('click', () => { DR.audio.toggleMute(); snd(); });
      DR.bus.on('mute-toggle', () => { DR.audio.toggleMute(); snd(); this.toast(DR.audio.isMuted() ? 'Som desligado' : 'Som ligado', 1200); });
      $('btn-book').addEventListener('click', () => DR.bus.emit('book'));
      // evita que toques na UI sejam interpretados como "select" XR
      document.querySelectorAll('.ui, .ui *, button').forEach((el) => el.addEventListener('beforexrselect', (e) => e.preventDefault()));
      // grão de filme animado
      const g = $('grain'), c = DR.textures.canvas(128, 128), ctx = c.getContext('2d');
      const draw = () => {
        const img = ctx.createImageData(128, 128);
        for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 255; }
        ctx.putImageData(img, 0, 0);
        g.style.backgroundImage = 'url(' + c.toDataURL() + ')';
      };
      draw(); setInterval(draw, 120);
      DR.bus.on('help', () => {
        if (DR.state.phase === 'placing') return;
        if (this.isHeadset()) { if (DR.panels.isOpen()) DR.panels.close(); else if (DR.state.phase === 'playing') DR.panels.menu(); }
        else this.toggleModal('modal-help');
      });
    },

    /** Dentro do headset não há DOM: os avisos passam para o HUD 3D e para painéis 3D. */
    isHeadset() {
      const sc = document.getElementById('scene');
      if (!(sc.is('vr-mode') || sc.is('ar-mode'))) return false;
      const sess = sc.renderer.xr.getSession();
      return !(sess && sess.domOverlayState);
    },

    show(id) { $(id).classList.remove('hidden'); },
    hide(id) { $(id).classList.add('hidden'); },
    toggleModal(id) { $(id).classList.toggle('hidden'); },

    enterGameUI() {
      this.hide('menu'); this.hide('end'); this.show('hud');
      if (DR.state.xrKind !== 'vr') this.show('crosshair');
    },

    toast(text, ms) {
      if (this.isHeadset()) { this.say(text, { journal: false }); return; }
      const t = $('toast'); t.textContent = text; t.classList.remove('hidden');
      clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), ms || 2200);
    },

    flash(kind, ms) {
      const f = $('flash');
      f.classList.toggle('white', kind === 'white');
      f.classList.add('on');
      setTimeout(() => f.classList.remove('on'), ms || 120);
    },

    /* ---------- HUD ---------- */
    hudModel() {
      const st = DR.state, S = DR.story.levels[st.level];
      if (!S) return null;
      return {
        title: S.title, objective: S.objective,
        found: st.levelClues[st.level], total: st.levelTotals[st.level],
        all: st.foundTotal(), allTotal: st.totalClues(),
      };
    },

    updateHud() {
      const m = this.hudModel();
      if (!m) return;
      const parts = m.title.split(' · ');
      $('hud-level').textContent = parts[0];
      $('hud-name').textContent = parts[1] || '';
      $('hud-found').textContent = m.found;
      $('hud-total').textContent = m.total;
      $('hud-objective').textContent = m.objective;
      DR.bus.emit('hud-changed', m);
    },

    prompt(label) {
      const p = $('prompt'), ch = $('crosshair');
      if (!label) { p.classList.add('hidden'); ch.classList.remove('active'); return; }
      const key = DR.state.xrKind ? 'GATILHO' : (matchMedia('(pointer: coarse)').matches ? 'TOCAR' : 'E');
      p.innerHTML = '<kbd>' + key + '</kbd>' + label;
      p.classList.remove('hidden'); ch.classList.add('active');
    },

    /* ---------- narrativa ---------- */
    say(lines, opts) {
      opts = opts || {};
      (Array.isArray(lines) ? lines : [lines]).forEach((l) => subQueue.push({ text: l, journal: opts.journal !== false }));
      if (!subBusy) this._next();
    },
    _next() {
      const el = $('subtitle');
      const item = subQueue.shift();
      if (!item) { subBusy = false; el.classList.add('hidden'); return; }
      subBusy = true;
      if (item.journal) DR.state.journal.push(item.text);
      el.classList.remove('hidden', 'fade'); el.textContent = '';
      let i = 0;
      clearInterval(typeTimer);
      typeTimer = setInterval(() => {
        el.textContent = item.text.slice(0, ++i);
        if (i >= item.text.length) clearInterval(typeTimer);
      }, 28);
      DR.bus.emit('subtitle', item.text);
      const hold = Math.max(3200, item.text.length * 62 + 1400);
      clearTimeout(subTimer);
      subTimer = setTimeout(() => {
        el.classList.add('fade');
        setTimeout(() => this._next(), 900);
      }, hold);
    },
    clearSay() { subQueue = []; subBusy = false; clearTimeout(subTimer); clearInterval(typeTimer); $('subtitle').classList.add('hidden'); },

    async titleCard(title, sub, ms) {
      if (this.isHeadset()) { this.say(title + (sub ? '. ' + sub : ''), { journal: false }); await DR.util.sleep(ms || 2800); return; }
      $('tc-title').textContent = title; $('tc-sub').textContent = sub || '';
      this.show('titlecard');
      await DR.util.sleep(ms || 2800);
      this.hide('titlecard');
    },

    /* ---------- marcação do espaço ---------- */
    placing(count, min, text, status) {
      if (text) this._placingText = text;
      if (status !== undefined) this._placingStatus = status;
      DR.bus.emit('placing-changed', { count, min, text: this._placingText, status: this._placingStatus });
      if (status) $('placing-count').dataset.status = status;
      $('placing-count').textContent = count + ' / ' + min + (count >= min ? '  ✓' : '');
      if (text) $('placing-text').textContent = text;
    },

    endScreen(secs) {
      const st = DR.state;
      const full = DR.config.maxLevel >= 3;
      $('end-title').textContent = full ? 'Escapaste' : 'Nível 1 concluído';
      $('end-text').textContent = full ? DR.story.ending.join(' ') : DR.story.demoEnd;
      const m = Math.floor(secs / 60), s = Math.round(secs % 60);
      $('end-stats').textContent = 'Tempo: ' + m + ' min ' + String(s).padStart(2, '0') + ' s. Pistas: ' + st.foundTotal() + ' de ' + st.totalClues() + '.';
      this.hide('hud'); this.hide('prompt'); this.hide('crosshair'); this.show('end');
    },
  };
})();
