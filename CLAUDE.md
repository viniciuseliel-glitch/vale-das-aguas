# Vale das Águas — guia do projeto

Jogo em voxel de construir represas, gerar energia e manter cidades que evoluem, com personagem, blocos e multiplayer. Roda no navegador (PC e celular).
Quem coordena é o agente `represa-planejador` (`.claude/agents/represa-planejador.md`). Design: `DESIGN.md`. Backlog: `PROGRESSO.md`.

## Rodar
- Jogar: abrir `jogar.html` (arquivo único, sem internet).
- Desenvolver: servidor `represa` do `.claude/launch.json` (porta 5650) abre `index.html` com os módulos soltos.
- Testes: `node tests/sim.test.mjs` (grupos em paralelo, ~15 s) e `node tests/jogador.mjs 36` (jogador simulado, ~40 s).
- Gerar `jogar.html` de novo depois de qualquer mudança: `node tools/empacotar.mjs`.

## Publicação
- Site: https://viniciuseliel-glitch.github.io/vale-das-aguas/ (repositório público `viniciuseliel-glitch/vale-das-aguas`, Pages na raiz da `main`).
- Atualizar: testes, `node tools/empacotar.mjs`, commit e push, só quando o usuário pedir. O repositório é público: nada pessoal nos arquivos, e commits com o e-mail noreply do GitHub.

## Decisões fixas
- three.js **0.160** e PeerJS **1.5.4** copiados em `vendor/`. Sem outras dependências no jogo; esbuild só para empacotar.
- `js/sim/*` e `js/dados.js` **não importam three.js** e rodam em Node.
- Modelos, texturas e sons são gerados por código.
- O mundo é um mapa de alturas em voxels: `h[i]` (altura), `mat[i]` (0 natural, 1 terra, 2 rocha, 3 concreto, 4 aterro), mais `vox` (coluna → y → bloco) com os blocos colocados e os que ficam suspensos sobre túneis. A superfície vista de cima é `topoDe(i)`; `h[i]` é o chão do vão mais baixo.
- A água só corre no vão mais baixo de cada coluna. Bloco solto acima vira teto (`agua.teto`/`agua.tampa`) e a passagem trabalha sob pressão. Comporta avulsa (`adufas`) é um teto que sobe e desce.
- Toda ação do jogador passa por `app.agir()` → `jogo.acao()`, que valida tudo: na rede, a entrada vem de estranhos.
- Multiplayer: quem abre a sala simula tudo e manda correções (`js/sim/rede.js`); o convidado roda só água e comportas. Conexão WebRTC direta por PeerJS (`js/conexao.js`), até 6 jogadores. Campo novo no estado precisa entrar em `SOLTOS` ou `LISTAS`.
- Potência = ρ·g·Q·H·η. Água conservada.
- Jogo sem final. Texto em português do Brasil.
- O save guarda só o que mudou no terreno: mexer na geração em `mundo.js` desloca saves antigos. Nesse caso, suba a chave `represa-save-v2` (em `js/main.js`).

## Escala
1 voxel = 4 m · 1 voxel³/s = 4 m³/s na tela (tempo comprimido) · 1 mês = 1 ciclo de dia = 60 s em 1× · 1 passo = 0,1 s.
Mapa 160 × 224. O rio corre para +z. Gargantas em `mundo.g1` (~70) e `mundo.g2` (~142).

## Código
| Arquivo | Função |
|---|---|
| `js/dados.js` | materiais, turbinas, custos, chuva, eras, missões |
| `js/sim/mundo.js` | geração do vale, cidades e árvores pela semente |
| `js/sim/agua.js` | água rasa em grade com inércia e atrito |
| `js/sim/jogo.js` | estado, barragens, erosão, turbinas, rede, cidades, metas, save |
| `js/sim/rede.js` | protocolo do multiplayer, sem saber do transporte |
| `js/conexao.js` | salas por PeerJS |
| `js/jogador.js` | personagem: colisão, nado, voo, mira, quebrar e colocar, toque |
| `js/render/bonecos.js` | jogadores, operários, partículas, toras |
| `js/render/terreno.js` | texturas, material voxel, malhas 16×16, montanhas do horizonte |
| `js/render/agua-malha.js` | superfície da água |
| `js/render/modelos.js` | prédios, árvores e equipamentos em microvoxel |
| `js/render/cena.js` | câmera, luz, céu, chuva, instâncias, prévias, mira |
| `js/ui.js`, `js/main.js`, `js/audio.js` | interface, laço principal, som |

O painel de navegador do Claude limita a página a ~3 fps. Para medir desempenho, cronometre `app.cena.quadro()` seguido de `readPixels`. `window.app` dá acesso ao jogo no console.
