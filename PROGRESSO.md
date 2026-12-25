# Vale das Águas — progresso

Formato: `- [ ] (área) tarefa — como saber que ficou pronto`. `[x]` feito, com evidência. `[!]` travado, com motivo.

## Feito
- [x] (qa) agente `represa-planejador` criado
- [x] (mundo) vale com duas gargantas e três cidades — testado em 5 sementes: as duas gargantas aceitam barragem
- [x] (agua) água com inércia, conservada — erro 0,00 no teste
- [x] (engenharia) 3 materiais, vertedouro, 3 turbinas, solar, eólica, linhas, alteamento, reparo, demolição, erosão — `tests/sim.test.mjs`
- [x] (cidades) crescimento, eras, apagão, alagamento, 10 missões e metas infinitas — `tests/jogador.mjs`
- [x] (graficos) voxels com textura e relevo, água com correnteza, dia e noite, chuva, prédios — 14 ms por quadro na alta (RX 580, 1440×860)
- [x] (interface) ferramentas, painéis, gráficos, celular 375×812 — barragem, turbina, linha e vertedouro feitos com cliques no navegador
- [x] (interface) publicado no GitHub Pages em 2026-12-25 — https://viniciuseliel-glitch.github.io/vale-das-aguas/ responde 200

- [x] (mundo) blocos em 3D, túneis e construções suspensas — grupo `blocos` em `tests/sim.test.mjs`
- [x] (agua) impulso, pressão em dutos, vasos comunicantes e cachoeiras — grupo `fisica`: os dois lados igualam, erro 0,000
- [x] (engenharia) ferramenta de túnel, comporta avulsa com automático, sirene com régua — grupo `equipamentos`
- [x] (interface) personagem com colisão, nado, voo, mochila, toque — testado no navegador, 13 ms por quadro na alta
- [x] (rede) multiplayer com sala e link — grupo `rede` (23 KB/s por convidado) e duas abas ligadas por PeerJS

## Pendente
- [ ] (rede) testar entre duas casas e em rede de celular — entrar em menos de 10 s; se falhar em 4G, avaliar servidor TURN
- [ ] (engenharia) bomba d'água e escada de peixes — a bomba sobe água gastando energia da rede
- [ ] (interface) conversa rápida entre jogadores — mensagem aparece sobre o personagem
- [ ] (interface) testar em um celular de verdade — 30 fps ou mais na qualidade média, toque confortável
- [ ] (interface) guia visual na primeira partida, com marcador na garganta — jogador novo fecha a primeira barragem em menos de 2 min
- [ ] (engenharia) usina reversível: bombeia de dia com solar, gera no pico — teste mostra a água subindo e a energia sobrando no pico
- [ ] (engenharia) vazão ecológica mínima e peixes, com efeito na satisfação — rio seco abaixo da barragem derruba a satisfação
- [ ] (cidades) abastecimento de água e irrigação disputando o lago com a energia — painel da cidade mostra o consumo de água
- [ ] (cidades) indústria e bairros com escolhas do jogador — consumo muda conforme a escolha
- [ ] (graficos) carros, barcos e pessoas em voxel — visíveis nas ruas e no lago, sem passar de 16 ms por quadro
- [ ] (mundo) outros vales: Amazônia (rio largo, queda baixa) e Andes (Pelton) — escolha na tela inicial
- [ ] (interface) vários jogos salvos — três espaços no menu
