/* THE DARK ROOM — estado global do jogo */
(function () {
  const DR = window.DR;

  // Níveis disponíveis nesta versão (1 a 3). Os restantes ficam inacessíveis.
  DR.config = { maxLevel: 3 };

  DR.state = {
    mode: 'demo',          // 'demo' | 'xr'
    space: 'auto',         // 'auto' (hit-test / sala procedural) | 'manual'
    xrKind: null,          // 'ar' | 'vr' quando em sessão XR
    paused: false,         // menu do X aberto: o jogo está parado
    phase: 'menu',         // menu | placing | playing | ended
    modal: false,          // painel 3D aberto
    level: 0,
    startedAt: 0,
    dims: { w: 5.5, d: 5, h: 2.7 },
    randomRoom: true,
    // progresso
    levelClues: { 1: 0, 2: 0, 3: 0 },
    levelTotals: { 1: 4, 2: 4, 3: 8 },
    code: [],              // nível 1
    codeFound: [null, null, null, null],
    piecesCollected: [],   // nível 2: fragmentos recolhidos (índice = cubo)
    puzzleSolution: [],    // nível 2: símbolo certo de cada cubo
    sequence: [],          // nível 3 (nomes de símbolos)
    symbolsFound: [],
    relationsFound: [],    // [{a,b}]
    journal: [],           // mensagens de narrativa
    notes: [],             // notas do livro (pistas encontradas, pela ordem em que foram achadas)

    foundTotal() { let n = 0; for (let i = 1; i <= DR.config.maxLevel; i++) n += this.levelClues[i]; return n; },
    totalClues() { let n = 0; for (let i = 1; i <= DR.config.maxLevel; i++) n += this.levelTotals[i]; return n; },

    reset() {
      this.phase = 'menu';
      this.modal = false;
      this.paused = false;
      this.level = 0;
      this.levelClues = { 1: 0, 2: 0, 3: 0 };
      this.code = [];
      this.codeFound = [null, null, null, null];
      this.piecesCollected = [];
      this.puzzleSolution = [];
      this.sequence = [];
      this.symbolsFound = [];
      this.relationsFound = [];
      this.journal = [];
      this.notes = [];
    },
  };
})();

DR.bound = { clues: [], masks: [] };   // pistas e máscaras que seguem planos WebXR

/* Erros: um erro numa parte do jogo (por exemplo, uma função de RM que o browser do Quest não aceita) não pode
 * parar as outras. Cada componente sensível corre dentro de DR.safe; o erro aparece uma vez dentro dos óculos. */
DR.VERSION = '20261218-r18';
DR._errSeen = {};
DR.reportError = function (where, e) {
  const msg = (e && (e.message || e.name)) || String(e);
  const key = where + ':' + msg;
  if (DR._errSeen[key]) return;
  DR._errSeen[key] = true;
  console.error('[' + where + ']', e);
  try { if (DR.ui && DR.ui.toast) DR.ui.toast('Erro em ' + where + ': ' + msg, 8000); } catch (e2) { /* nada */ }
};
DR.safe = function (where, fn) { return function () { try { return fn.apply(this, arguments); } catch (e) { DR.reportError(where, e); } }; };
window.addEventListener('error', (ev) => DR.reportError('página', ev.error || ev.message));
window.addEventListener('unhandledrejection', (ev) => DR.reportError('página', ev.reason));

/* Vibração dos comandos (WebXR Gamepad haptics). hand: 'right' (lanterna), 'left' ou 'both'.
 * intensity 0–1, ms duração. Sem comandos (computador) não faz nada. */
DR.haptic = function (hand, intensity, ms) {
  const ids = hand === 'both' ? ['handR', 'handL'] : [hand === 'left' ? 'handL' : 'handR'];
  ids.forEach((id) => {
    try {
      const el = document.getElementById(id), tc = el && el.components['tracked-controls'];
      const src = tc && tc.controller, gp = src && src.gamepad;
      if (!gp) return;
      if (gp.hapticActuators && gp.hapticActuators[0] && gp.hapticActuators[0].pulse) gp.hapticActuators[0].pulse(intensity, ms);
      else if (gp.vibrationActuator && gp.vibrationActuator.playEffect) gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: intensity, weakMagnitude: intensity });
    } catch (e) { /* comando sem vibração */ }
  });
};
