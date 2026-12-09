# THE DARK ROOM — Adaptive Escape Room (A-Frame / WebXR)

Protótipo de um Escape Room em realidade aumentada/mista para a UC *Ambientes Interativos de Realidade Virtual*.
A sala **não é fixa**: adapta-se ao espaço físico (AR hit-test), às dimensões definidas pelo utilizador (modo manual) ou
é gerada proceduralmente (modo DEMO). Tudo está às escuras; só a lanterna revela as pistas.

## Como correr

Sem *build*: HTML + CSS + JS e A-Frame 1.8 incluído em `vendor/`.

```bash
python3 -m http.server 8000      # ou: npx serve .
# abrir http://localhost:8000
```

* **DEMO (PC)** — escolher *DEMO* e `START GAME`. Clicar no ecrã captura o rato.
  `WASD` mover · `Shift` correr · `E`/clique interagir · `F` lanterna · roda do rato foca o feixe · `Q` fecha painéis · `N` livro de notas · `H` ajuda.
  Em telemóvel sem WebXR, a orientação do dispositivo controla a lanterna (toque = interagir).
* **WebXR (Quest / Chrome Android)** — exige **HTTPS** (ou `localhost` via `adb reverse tcp:8000 tcp:8000`).
  Opções: `ngrok http 8000`, `npx local-ssl-proxy`, ou GitHub Pages.
  * **AR**: marca paredes/mesas/chão com a mira (toque / gatilho). A sala real fica quase preta, exceto onde o feixe passa.
  * **VR**: sala virtual à medida. Comando direito = lanterna. Gatilho usa · grip liga/desliga a lanterna · A dica · B fecha o painel ou desfaz · X menu 3D (dica, som, livro, controlos) · Y livro de notas · stick esquerdo anda · stick direito roda 30º. Na marcação do espaço, A ou X concluem.
* `?reveal` no URL mostra todas as pistas (debug); `?autostart` salta o menu.

## Arquitetura

```
index.html                 cena A-Frame + todo o DOM de UI dentro de #overlay (funciona com WebXR DOM overlay)
css/style.css              estética: preto/cinzento, detalhes vermelhos, grão e vinheta
js/core/                   módulos (namespace global DR, sem dependências de build)
  util.js  state.js        utilitários + barramento de eventos (DR.bus) · estado global do jogo
  layout.js                ★ geração adaptativa: superfícies (pos+normal+tipo) a partir de sala virtual OU âncoras reais
  levels.js                progressão e lógica dos níveis (spawn de pistas/estações, conclusão, final)
  panels.js                painéis 3D interativos: teclado, mesa de montagem, altar de símbolos
  story.js  ui.js          narrativa (legendas + diário) · HUD, menus, cartões de título
  input.js  audio.js       entradas unificadas (teclado/rato/toque/XR) · som sintetizado (WebAudio)
  textures.js              texturas procedurais (paredes, números riscados, símbolos, sigilo e peças do puzzle)
js/components/             componentes A-Frame
  flashlight.js            SpotLight + cone volumétrico; sistema `torch` expõe o feixe (origem, direção, ângulo)
  hidden-clue.js           ★ pista invisível; revela-se progressivamente só sob luz direta (cone + alcance + orientação + oclusão)
  interaction.js           raio de pontaria vs `interactable` e vs geometria sólida (interação + colisão/oclusão)
  dark-veil.js             AR: esfera negra com máscara cónica => escuridão sobre a sala real
  anchor-placer.js         AR hit-test (e fallbacks) para marcar superfícies
  room-builder.js          sala virtual (DEMO/MANUAL) com adereços e texturas; oculta em AR
  locomotion.js            WASD com colisões / stick VR
  vr-hud.js  ui-button.js  HUD 3D para headsets · botões/etiquetas 3D desenhados em canvas
  props.js                 glifos, terminais, LED, porta
js/main.js                 menu, deteção WebXR, escolha de modo e espaço, arranque
```

### Fluxo do espaço adaptável
1. **AR + automático**: `anchor-placer` usa `XRHitTestSource`; cada toque guarda `{pos, normal}` → `Layout.fromAnchors`
   classifica (parede/mesa/chão/teto), escolhe a porta e completa com pontos sintéticos se faltarem.
2. **Manual / DEMO / VR**: `Layout.virtual` cria uma sala com dimensões (aleatórias ou introduzidas), porta e adereços
   (mesas, caixotes, estantes…) sem sobreposições; o jogador pode ainda marcar âncoras que passam a ter prioridade.
3. `Layout.pick()` escolhe superfícies com **amostragem de máxima dispersão**, por isso as pistas ficam espalhadas e a
   disposição muda em cada partida (códigos, sequências e sigilo também são aleatórios).

### Lanterna
Uma lanterna de alumínio em primeira pessoa, sem mãos: luz *spot*, corpo torneado (geometria `lathe`, perfil rodado), cabo serrilhado, anel vermelho, botão com LED, refletor e vidro, tudo descrito em `index.html` (`#torch`) com primitivas do A-Frame e *mixins*; treme ao de leve (`animation`). Em primeira pessoa roda sempre para o ponto que a mira está a ver, por isso o centro do feixe coincide com o ponto do ecrã (`flashlight.js`, `aim()`). No Quest substitui o comando direito.

### Livro de notas (na mão esquerda)
As pistas encontradas **não ficam à vista no ecrã**. Escrevem-se sozinhas num livro de couro (capa gravada, lombada com nervuras, cantos em latão e fita vermelha) que paira em baixo à esquerda (tecla `N`, botão "Livro", ou Y no Quest / menu 3D). Abre com uma animação e dá para andar e apontar com ele aberto;
pela ordem em que foram achadas: os números com os traços da posição, os fragmentos com o símbolo, os símbolos e as setas.
O jogador tem de juntar as peças. Há uma página por nível e uma de diário. O modelo está em `index.html` (`#book-hand`, com as poses como animações) e o JS (`book.js`, `book-hand.js`) só guarda as notas e desenha a página. Setas ← → ou o stick esquerdo (Quest) viram a página.

### Mecânica da lanterna
O feixe (`torch.beam`) é um cone matemático partilhado. Cada `hidden-clue` calcula o ângulo ao eixo do feixe (descontando
o tamanho angular do objeto), alcance, se a superfície olha para o jogador e se há oclusão (raycast). Sob luz direta o
valor `r` sobe (≈1 s) e a opacidade cresce com cintilação; sem luz volta a desvanecer. Em AR o `dark-veil` aplica a mesma
máscara a uma esfera preta, deixando ver a sala real apenas dentro do feixe.

## Níveis
| Nível | Mecânica |
|---|---|
| 1 · O código | 4 números escondidos (parede, mesa ou objeto, perto da porta, chão ou objeto). Cada um tem traços que indicam a posição. O código escreve-se num teclado 3D e abre a porta. |
| 2 · O puzzle | 4 fragmentos de fotografia escondidos, cada um com o símbolo certo de um cubo. Na sala há 4 cubos de pedra com 4 desenhos cada; rodam-se 90º até todos mostrarem o símbolo certo (estilo Uncharted). |
| 3 · A verdade | 5 placas de símbolos (1 isca) e 3 setas A→B→C→D escondidas. Descobrir a sequência e introduzi-la no altar abre a porta. |

## Notas e limitações
* Testado em Chromium desktop (modo DEMO, manual e os três níveis até ao final). O código WebXR (hit-test, controladores, véu AR,
  HUD 3D) está implementado mas **precisa de ser validado em dispositivo** (Quest 3 / Android Chrome).
* O hit-test deteta o que o dispositivo expõe; paredes só são detetadas em dispositivos com *scene understanding*.
  Em caso de falha há fallback para marcação por olhar e para o modo manual.
* A orientação dos controladores usa `laser-controls` (targetRaySpace); se o aparelho for diferente pode ser preciso ajustar `flashlight.js`.
