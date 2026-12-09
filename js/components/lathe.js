/* THE DARK ROOM — geometria "lathe" para usar em HTML: um perfil (raio altura, …) rodado à volta do eixo Z.
 * Serve para peças torneadas (a lanterna) sem escrever geometria em JavaScript:
 *   <a-entity geometry="primitive: lathe; profile: 0.03 0, 0.03 0.05, 0.02 0.07" material="…"></a-entity> */
AFRAME.registerGeometry('lathe', {
  schema: {
    profile: { default: '0.01 0, 0.01 0.1' },
    segments: { default: 40 },
  },
  init(data) {
    const pts = data.profile.split(',').map((s) => {
      const [r, z] = s.trim().split(/\s+/).map(Number);
      return new THREE.Vector2(r, z);
    });
    const g = new THREE.LatheGeometry(pts, data.segments);
    g.rotateX(Math.PI / 2);                 // eixo de revolução passa de Y para Z
    this.geometry = g;
  },
});
