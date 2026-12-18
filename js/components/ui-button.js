/* THE DARK ROOM — botão/etiqueta 3D desenhado em canvas (painéis de teclado, puzzle e símbolos).
 * Os painéis são "ecrãs" emissivos (MeshBasicMaterial) para serem legíveis mesmo às escuras. */
const w_ = (g) => g.canvas.width;

AFRAME.registerComponent('ui-button', {
  schema: {
    w: { default: 0.1 }, h: { default: 0.1 },
    label: { default: '' }, img: { default: '' },     // img = chave de glifo (ex.: "sym:eye")
    size: { default: 0.5 },                           // altura do texto relativa à altura do botão
    bg: { default: '#101012' }, fg: { default: '#e6dcd2' }, line: { default: '#5a5652' },
    selected: { default: false }, disabled: { default: false },
    flash: { default: '' },                            // cor temporária (feedback certo/errado)
    static: { default: false }, align: { default: 'center' },
    wrap: { default: false }, fontpx: { default: 26 },    // texto corrido com quebra de linha
    depth: { default: 0 },                             // > 0: botão 3D com volume (acende ao apontar, afunda ao carregar)
  },

  init() {
    const D = this.data;
    this.px = 900;                                      // píxeis por metro
    const cw = Math.max(32, Math.min(1024, Math.round(D.w * this.px)));
    const ch = Math.max(32, Math.min(1024, Math.round(D.h * this.px)));
    this.canvas = DR.textures.canvas(cw, ch);
    this.tex = DR.textures.texFrom(this.canvas);
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false, transparent: D.bg === 'transparent' });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(D.w, D.h), mat);
    this.mesh.userData.layer = D.static ? 0 : 2;          // ordem de desenho: placas atrás, botões à frente
    if (D.depth > 0) {
      // botão físico: corpo com espessura (aresta escura) e a face desenhada à frente
      this.body = new THREE.Mesh(new THREE.BoxGeometry(D.w + 0.008, D.h + 0.008, D.depth), new THREE.MeshBasicMaterial({ color: 0x141416, toneMapped: false }));
      this.body.position.z = D.depth / 2;
      this.body.userData.layer = 1;
      this.mesh.position.z = D.depth + 0.0008;
      this.cap = new THREE.Group(); this.cap.add(this.body, this.mesh);
      this.el.setObject3D('mesh', this.cap);
      this.el.addEventListener('interact', () => {
        if (D.disabled) return;
        this.cap.position.z = -D.depth * 0.6;                 // afunda
        clearTimeout(this.pt); this.pt = setTimeout(() => { if (this.cap) this.cap.position.z = this.hover ? 0.008 : 0; }, 140);
      });
    } else this.el.setObject3D('mesh', this.mesh);
    this.hover = false;
    this.el.addEventListener('hover-start', () => { this.hover = true; if (this.cap) this.cap.position.z = 0.008; this.draw(); });
    this.el.addEventListener('hover-end', () => { this.hover = false; if (this.cap) this.cap.position.z = 0; this.draw(); });
    this.draw();
  },

  update() { if (this.canvas) this.draw(); },

  draw() {
    const D = this.data, g = this.canvas.getContext('2d'), w = this.canvas.width, h = this.canvas.height;
    let bg = D.bg, line = D.line, fg = D.fg;
    if (!D.static) {
      if (this.hover && !D.disabled) { line = '#b3121a'; bg = '#1a1214'; }
      if (D.selected) { line = '#e6dcd2'; bg = '#2a1114'; }
    }
    if (D.flash) { bg = D.flash; }
    if (D.disabled) fg = '#4a4846';
    g.clearRect(0, 0, w, h);
    if (D.depth > 0 && !D.static) {
      // face do botão: relevo em degradê; a apontar fica cor de âmbar (a cor da lanterna) e o corpo acende
      const hot = (this.hover || D.selected) && !D.disabled;
      const grd = g.createLinearGradient(0, 0, 0, h);
      if (D.flash) { grd.addColorStop(0, D.flash); grd.addColorStop(1, D.flash); }
      else if (hot) { grd.addColorStop(0, '#ffd08a'); grd.addColorStop(0.5, '#f59a3c'); grd.addColorStop(1, '#c8641c'); }
      else { grd.addColorStop(0, '#4b4a4e'); grd.addColorStop(0.5, '#2c2b2f'); grd.addColorStop(1, '#1c1b1e'); }
      g.fillStyle = grd; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 0, w, Math.max(2, h * 0.06));     // brilho na aresta de cima
      g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, h - Math.max(2, h * 0.06), w, Math.max(2, h * 0.06));
      g.lineWidth = 3; g.strokeStyle = hot ? '#ffe2b0' : (D.line === '#b3121a' ? '#b3121a' : 'rgba(0,0,0,0.6)');
      g.strokeRect(1.5, 1.5, w - 3, h - 3);
      if (this.body) this.body.material.color.setHex(hot ? 0x8a4412 : 0x141416);
      fg = D.disabled ? '#5a5856' : '#ffffff';
      g.shadowColor = hot ? 'rgba(90,40,0,0.8)' : 'rgba(0,0,0,0.9)'; g.shadowBlur = 6; g.shadowOffsetY = 2;
      if (D.img) {
        const src = DR.textures.glyph(D.img).canvas, sz = Math.min(w, h) * 0.8;
        g.drawImage(src, (w - sz * (src.width / src.height)) / 2, (h - sz) / 2, sz * (src.width / src.height), sz);
      }
      if (D.label) {
        g.fillStyle = fg; g.font = `700 ${Math.round(h * D.size)}px "Helvetica Neue", Arial, sans-serif`;
        g.textBaseline = 'middle'; g.textAlign = 'center';
        g.fillText(D.label.toUpperCase(), w / 2, h / 2 + h * 0.03, w - 24);
      }
      g.shadowColor = 'transparent'; g.shadowBlur = 0; g.shadowOffsetY = 0;
      this.tex.needsUpdate = true;
      return;
    }
    if (D.bg !== 'transparent') { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
    g.lineWidth = D.static ? 2 : 4; g.strokeStyle = line;
    if (D.bg !== 'transparent') g.strokeRect(g.lineWidth / 2, g.lineWidth / 2, w - g.lineWidth, h - g.lineWidth);
    if (D.img) {
      const src = DR.textures.glyph(D.img).canvas, s = Math.min(w, h) * 0.86;
      g.globalAlpha = D.disabled ? 0.25 : 1;
      g.drawImage(src, (w - s * (src.width / src.height)) / 2, (h - s) / 2, s * (src.width / src.height), s);
      g.globalAlpha = 1;
    }
    if (D.label && D.wrap) {
      g.fillStyle = fg; g.font = `${D.fontpx}px "Helvetica Neue", Arial, sans-serif`; g.textBaseline = 'top'; g.textAlign = 'left';
      let y = 14;
      D.label.split('\n').forEach((para) => {
        let line = '';
        para.split(' ').forEach((w) => {
          const t = line ? line + ' ' + w : w;
          if (g.measureText(t).width > w_(g) - 28 && line) { g.fillText(line, 14, y); y += D.fontpx * 1.3; line = w; } else line = t;
        });
        g.fillText(line, 14, y); y += D.fontpx * 1.5;
      });
    } else if (D.label) {
      g.fillStyle = fg;
      g.font = `600 ${Math.round(h * D.size)}px "Helvetica Neue", Arial, sans-serif`;
      g.textBaseline = 'middle';
      g.textAlign = D.align;
      const x = D.align === 'left' ? 14 : D.align === 'right' ? w - 14 : w / 2;
      g.fillText(D.label, x, h / 2 + h * 0.03, w - 24);
    }
    this.tex.needsUpdate = true;
  },

  remove() {
    clearTimeout(this.pt);
    this.tex.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.body) { this.body.geometry.dispose(); this.body.material.dispose(); }
    this.el.removeObject3D('mesh');
  },
});
