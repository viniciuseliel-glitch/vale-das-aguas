// Dados puros do jogo: tudo que se ajusta para equilibrar mora aqui.

// Escala: 1 voxel = 4 m. A vazão tem o tempo comprimido: 1 voxel³/s vale 4 m³/s na tela.
export const M_POR_VOXEL = 4;
export const M3S_POR_Q = 4;
export const SEG_POR_MES = 60;       // 1 mês do jogo = 1 ciclo de dia e noite = 60 s em 1×
export const TARIFA = 1.15;          // R$ mi por MW médio entregue em um mês
export const TARIFA_FAIXA = 30;         // acima disto (MW) a tarifa cai para 40%: quem cresce vende mais barato
export const MANUTENCAO = 0.008;       // por mês, sobre o valor das obras
export const TARIFA_EXPORTA = 0.35;  // excedente vendido ao sistema nacional
export const DINHEIRO_INICIAL = 90;

export const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
// Regime de chuvas do Sudeste brasileiro: cheia no verão, seca no inverno.
export const CHUVA = [1.9, 1.8, 1.5, 1.0, 0.72, 0.55, 0.46, 0.4, 0.5, 0.8, 1.2, 1.6];
export const VAZAO_BASE = 40;

// Materiais de barragem. talude = quantos voxels a base alarga para cada voxel de altura.
export const MATERIAIS = {
  terra: { id: 1, nome: 'Terra', custo: 0.011, jus: 1.5, mon: 1.2, meia: 1.5, erosao: 1, nivel: 1, max: 14,
    dica: 'Barata, mas precisa de base larga. Se a água passar por cima, ela se desfaz.' },
  rocha: { id: 2, nome: 'Enrocamento', custo: 0.024, jus: 1.1, mon: 0.9, meia: 1.5, erosao: 0.25, nivel: 2, max: 22,
    dica: 'Pedra compactada. Aguenta um galgamento curto.' },
  concreto: { id: 3, nome: 'Concreto', custo: 0.07, jus: 0.7, mon: 0, meia: 1.3, erosao: 0, nivel: 3, max: 34,
    dica: 'Barragem de gravidade: fina, alta e não erode.' },
};

// Turbinas: q = engolimento máximo (voxel³/s); h = queda [mínima, ideal de, ideal até, máxima] em voxels.
export const TURBINAS = {
  kaplan: { nome: 'Kaplan', custo: 16, q: 11, h: [1.5, 3, 11, 17], eta: 0.92, nivel: 1,
    dica: 'Para quedas baixas (12 a 44 m) e muita água.' },
  francis: { nome: 'Francis', custo: 34, q: 17, h: [5, 10, 24, 32], eta: 0.94, nivel: 3,
    dica: 'A mais usada no Brasil. Quedas médias (40 a 96 m).' },
  pelton: { nome: 'Pelton', custo: 40, q: 9, h: [13, 20, 60, 80], eta: 0.9, nivel: 4,
    dica: 'Quedas altas (acima de 80 m) com pouca água.' },
};

export const RENOVAVEIS = {
  solar: { nome: 'Parque solar', custo: 14, mw: 6, nivel: 2, dica: 'Só gera de dia. Guarda água para o pico da noite.' },
  eolica: { nome: 'Torre eólica', custo: 18, mw: 6, nivel: 3, dica: 'Rende mais no alto e na estação seca.' },
};

// Blocos que o personagem quebra e coloca. preco = R$ mi quando a mochila não tem; dureza = segundos para quebrar.
export const BLOCOS = [null,
  { nome: 'Terra', preco: 0.012, dureza: 0.25, ero: 1.2 }, { nome: 'Pedra', preco: 0.025, dureza: 0.55, ero: 0.2 },
  { nome: 'Concreto', preco: 0.07, dureza: 0.8, ero: 0 }, { nome: 'Tronco', preco: 0.03, dureza: 0.4, ero: 0 },
  { nome: 'Tábua', preco: 0.02, dureza: 0.35, ero: 0 }, { nome: 'Tijolo', preco: 0.04, dureza: 0.6, ero: 0 },
  { nome: 'Vidro', preco: 0.05, dureza: 0.15, ero: 0 }, { nome: 'Areia', preco: 0.012, dureza: 0.2, ero: 1.8 },
  { nome: 'Lâmpada', preco: 0.06, dureza: 0.15, ero: 0 },
  null, { nome: 'Grama', preco: 0.012, dureza: 0.25, ero: 1.2 }]; // 10 é o balde na barra; 11 só nasce de grama suspensa sobre escavação
export const MOCHILA = { 1: 64, 2: 64, 3: 16, 4: 16, 5: 64, 6: 32, 7: 32, 8: 16, 9: 12 };

// Túneis: l = largura, h = altura, em blocos. A água corre dentro deles sob pressão.
export const TUNEIS = {
  galeria: { nome: 'Galeria', l: 1, h: 2, dica: 'Passagem estreita, para pessoas ou pouca água.' },
  adutora: { nome: 'Túnel de desvio', l: 3, h: 3, dica: 'Desvia o rio por dentro da montanha. Ponha uma comporta para controlar.' },
};
export const CUSTO = { tunel: 0.015, adufa: 1, adufaArea: 0.2, sirene: 0.8,  vertedouro: 6, linha: 0.09, linhaFixa: 1, escavar: 0.02, aterrar: 0.02 };

// Pico às 19h, vale de madrugada (curva de carga típica).
export const CARGA = [0.62, 0.58, 0.56, 0.55, 0.57, 0.64, 0.76, 0.88, 0.95, 1.0, 1.02, 1.03,
  1.0, 1.02, 1.04, 1.04, 1.06, 1.14, 1.32, 1.42, 1.36, 1.18, 0.95, 0.75];

// Cada tipo de prédio: quantas pessoas cabem e a partir de que população aparece.
export const PREDIOS = [
  { nome: 'casa', cap: 440, pop: 0 },
  { nome: 'sobrado', cap: 1400, pop: 5000 },
  { nome: 'predio', cap: 6000, pop: 16000 },
  { nome: 'torre', cap: 20000, pop: 60000 },
];
export const ERAS = [
  { pop: 0, nome: 'Vila', kw: 0.9 },
  { pop: 6000, nome: 'Cidade pequena', kw: 1.0 },
  { pop: 20000, nome: 'Cidade', kw: 1.1 },
  { pop: 60000, nome: 'Cidade grande', kw: 1.2 },
  { pop: 150000, nome: 'Metrópole', kw: 1.3 },
];
export const eraDe = (pop) => { let e = 0; ERAS.forEach((x, i) => { if (pop >= x.pop) e = i; }); return e; };

// Nível da companhia: população com luz de verdade.
export const NIVEIS = [0, 0, 7000, 16000, 45000];
export const NIVEL_ABRE = {
  2: 'Enrocamento e parque solar', 3: 'Concreto, turbina Francis e torre eólica', 4: 'Turbina Pelton',
};

export const MISSOES = [
  { id: 'blocos', txt: 'Coloque 10 blocos com seu personagem', dica: 'Segure o botão esquerdo para quebrar, use o direito para colocar. Números trocam de bloco.', toque: 'Mire com o dedo direito e use os botões Quebrar e Colocar. Toque num bloco da barra para trocar.', premio: 3, feito: (j) => j.blocosPostos >= 10 },
  { id: 'represa', txt: 'Feche a garganta do rio com uma barragem', dica: 'Aperte B e escolha Barragem: marque uma margem alta e depois a outra. Fique perto para a obra andar mais rápido.', premio: 5, feito: (j) => j.turbinas.length > 0 || j.barragens.some((b) => b.pronta) },
  { id: 'turbina', txt: 'Instale uma turbina Kaplan na barragem', dica: 'Escolha a turbina e clique na parte mais funda da barragem, onde passava o rio.', premio: 5, feito: (j) => j.turbinas.length > 0 },
  { id: 'linha', txt: 'Leve energia até uma cidade', dica: 'Ferramenta Linha: clique na usina e depois na cidade.', premio: 8, feito: (j) => j.cidades.some((c) => c.atendida > 0.5) },
  { id: 'vertedouro', txt: 'Construa um vertedouro', dica: 'É por ele que a cheia passa sem destruir a barragem. Clique em cima da barragem.', premio: 6, feito: (j) => j.comportas.length > 0 },
  { id: 'sirene', txt: 'Instale uma sirene de nível', dica: 'Ferramenta Sirene, na margem do rio ou do lago. Ela toca quando a água passa da marca e reduz o prejuízo se a cidade alagar.', premio: 3, feito: (j) => j.sirenes.length > 0 },
  { id: 'pop7', txt: 'Alcance 7.000 pessoas com luz', dica: 'Cidade sem apagão cresce sozinha. Mais turbinas, mais gente.', premio: 15, feito: (j) => j.popLuz() >= 7000 },
  { id: 'duas', txt: 'Ligue uma segunda cidade', dica: 'Linhas também ligam cidade com cidade.', premio: 15, feito: (j) => j.cidades.filter((c) => c.atendida > 0.5).length >= 2 },
  { id: 'mw25', txt: 'Gere 25 MW ao mesmo tempo', dica: 'Mais queda ou mais água: a potência é o produto das duas.', premio: 20, feito: (j) => j.geracao >= 25 },
  { id: 'tunel', txt: 'Cave um túnel e feche com uma comporta', dica: 'Ferramenta Túnel: marque a entrada e a saída na encosta. Depois ponha a Comporta dentro dele.', premio: 12, feito: (j) => j.adufas.length > 0 },
  { id: 'pop30', txt: 'Alcance 30.000 pessoas com luz', dica: 'Uma segunda barragem rio acima usa a mesma água duas vezes.', premio: 30, feito: (j) => j.popLuz() >= 30000 },
  { id: 'tres', txt: 'Ligue as três cidades', dica: 'A do planalto fica longe: conte o custo da linha.', premio: 30, feito: (j) => j.cidades.filter((c) => c.atendida > 0.5).length >= 3 },
  { id: 'pop100', txt: 'Alcance 100.000 pessoas com luz', dica: 'Solar de dia e vento na seca poupam água para o pico.', premio: 60, feito: (j) => j.popLuz() >= 100000 },
];
