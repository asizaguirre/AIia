/**
 * BusinessSegments.ts — Segmentos do Negócio & Aprendizado para os Agentes IA (AIia & AIex)
 * Single Source of Truth para matriz, filiais, cardápio público e estudos de mercado.
 */

export type BusinessSegmentId =
  | "pizzaria"
  | "hamburgueria"
  | "japonesa"
  | "marmitaria"
  | "pastelaria"
  | "acaiteria"
  | "cafeteria"
  | "churrascaria"
  | "saudavel"
  | "outro";

export interface SegmentDish {
  name: string;
  price: number;
  description: string;
  xp?: number;
  customAddons: string[];
  removals: string[];
}

export interface SegmentMarketInsight {
  metric: string;
  insight: string;
  recommendation: string;
}

export interface BusinessSegmentProfile {
  id: BusinessSegmentId;
  label: string;
  icon: string;
  badge: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultSpecialties: string;
  defaultKeyIngredients: string;
  defaultTargetTicket: string;
  defaultTargetMargin: string;
  defaultBusinessTone: string;
  defaultMarketFocus: string;
  marketInsights: SegmentMarketInsight[];
  sampleDishes: SegmentDish[];
}

export const BUSINESS_SEGMENTS: Record<BusinessSegmentId, BusinessSegmentProfile> = {
  pizzaria: {
    id: "pizzaria",
    label: "Pizzaria & Forneria Artesanal",
    icon: "🍕",
    badge: "Forno & Fermentação",
    defaultTitle: "Forneria & Pizzaria Artesanal",
    defaultDescription:
      "Pizzas artesanais com fermentação lenta de 48h, farinha italiana 00, molho de tomates rústicos San Marzano e forno em alta temperatura. Monte do seu jeito e receba quentinho em casa!",
    defaultSpecialties:
      "Pizzas napolitanas e tradicionais de longa fermentação 48h, borda vulcão recheada, massas finas e crocantes com cobertura farta",
    defaultKeyIngredients:
      "Farinha italiana tipo 00, Muçarela de búfala fresca, Tomate pelati San Marzano, Manjericão fresco de horta, Catupiry original, Parmesão maturado",
    defaultTargetTicket: "R$ 65 a R$ 95",
    defaultTargetMargin: "68%",
    defaultBusinessTone: "Acolhedor, apaixonado pela gastronomia italiana, artesanal e familiar",
    defaultMarketFocus:
      "Pico de demanda sexta a domingo à noite; diferenciação pela qualidade da massa de fermentação lenta e alto valor percebido de bordas recheadas",
    marketInsights: [
      {
        metric: "Pico de Sexta e Sábado",
        insight: "72% das vendas ocorrem entre 19h e 22h30 nas noites de fim de semana.",
        recommendation: "Programar pré-abertura de massas e estoque de embalagens térmicas com 2h de antecedência.",
      },
      {
        metric: "Borda Vulcão e Recheios",
        insight: "Adicionar borda recheada aumenta o ticket médio em até 22% com margem líquida superior a 75%.",
        recommendation: "Destacar a opção de borda recheada logo na etapa de personalização dos itens.",
      },
      {
        metric: "Combos Família",
        insight: "Combos de 2 pizzas grandes + bebida têm 3.4x mais conversão em grupos familiares.",
        recommendation: "Posicionar o Combo Família no topo do cardápio público para atrair grupos.",
      },
    ],
    sampleDishes: [
      {
        name: "Pizza Margherita D.O.P. Especial",
        price: 68.9,
        description:
          "Massa de longa fermentação 48h, molho San Marzano, fatias de muçarela de búfala fresca, azeite extravirgem e manjericão fresco colhido no dia.",
        xp: 75,
        customAddons: [
          "Borda Vulcão Catupiry (+R$ 14,00)",
          "Búfala Extra (+R$ 12,00)",
          "Alho Dourado Crocante (+R$ 4,50)",
          "Azeite Trufado (+R$ 6,00)",
        ],
        removals: ["Sem Manjericão", "Sem Parmesão", "Massa Fina Crocante"],
      },
      {
        name: "Pizza Calabresa Artesanal Defumada",
        price: 64.9,
        description:
          "Molho de tomates rústicos, calabresa artesanal especial defumada fininha, cebola roxa marinada, azeitonas pretas chilenas e orégano fresco.",
        xp: 65,
        customAddons: [
          "Catupiry Original (+R$ 12,00)",
          "Borda Recheada Cheddar Inglês (+R$ 14,00)",
          "Bacon Artesanal Crocante (+R$ 5,00)",
        ],
        removals: ["Sem Cebola", "Sem Azeitona", "Pouco Molho"],
      },
      {
        name: "Pizza Quatro Queijos Nobres com Mel",
        price: 74.9,
        description:
          "Combinação harmônica de muçarela nobre, queijo gorgonzola dolce, provolone defumado e brie cremoso, finalizada com suave fio de mel.",
        xp: 80,
        customAddons: [
          "Borda Vulcão Recheada (+R$ 14,00)",
          "Gorgonzola Extra (+R$ 9,00)",
          "Nozes Picadas (+R$ 6,00)",
        ],
        removals: ["Sem Gorgonzola", "Sem Mel", "Massa Tradicional"],
      },
      {
        name: "Combo Família Forneria (2 Grandes + Guaraná 2L)",
        price: 139.9,
        description:
          "Duas pizzas artesanais tamanho família à sua escolha entre as favoritas da casa, acompanhadas de refrigerante 2L super gelado.",
        xp: 150,
        customAddons: [
          "2x Borda Recheada Catupiry (+R$ 24,00)",
          "Pizza Doce Banana com Canela Brotinho (+R$ 29,90)",
        ],
        removals: ["Sem Cebola na Calabresa"],
      },
    ],
  },

  hamburgueria: {
    id: "hamburgueria",
    label: "Hamburgueria Artesanal & Smoked",
    icon: "🍔",
    badge: "Fogo & Brasa",
    defaultTitle: "AlEx Prime Burger & Smoked",
    defaultDescription:
      "Burgers artesanais defumados em lenha nobre, blend Angus certificado, pão brioche amanteigado e queijos especiais. Monte do seu jeito com ingredientes frescos!",
    defaultSpecialties:
      "Burgers artesanais no fogo e smash crocante na chapa, defumação em lenha de macieira, molhos autorais da casa",
    defaultKeyIngredients:
      "Blend Angus 180g selado no fogo, Bacon artesanal crocante, Queijo cheddar inglês duplo, Pão brioche amanteigado, Molho especial da casa",
    defaultTargetTicket: "R$ 45 a R$ 65",
    defaultTargetMargin: "65%",
    defaultBusinessTone: "Moderno, despojado, suculento e focado em sabor extremo",
    defaultMarketFocus:
      "Combos rápidos com batatas artesanais, adicionais com margem alta e programas de fidelidade",
    marketInsights: [
      {
        metric: "Venda Cruzada de Batatas",
        insight: "Combos com batata rústica e maionese verde elevam margem média em 18%.",
        recommendation: "Oferecer upgrade de batata rústica direto na customização.",
      },
    ],
    sampleDishes: [
      {
        name: "Burger Defumado AlEx Royal",
        price: 42.9,
        description:
          "Pão brioche, blend Angus 180g selado no fogo, queijo cheddar inglês derretido, cebola caramelizada e molho secreto da casa.",
        xp: 65,
        customAddons: ["Bacon Crocante (+R$ 4,50)", "Cheddar Extra (+R$ 3,50)", "Blend Extra 180g (+R$ 8,50)"],
        removals: ["Sem Cebola", "Sem Molho", "Ponto Bem Passado"],
      },
      {
        name: "Combo Lendário (Burger + Fritas + Refri)",
        price: 58.9,
        description:
          "Nosso clássico burger acompanhado de batatas rústicas com páprica defumada e refrigerante artesanal gelado.",
        xp: 90,
        customAddons: ["Molho Especial (+R$ 2,50)", "Queijo Duplo (+R$ 3,50)", "Bacon Extra (+R$ 4,50)"],
        removals: ["Sem Picles", "Sem Cebola"],
      },
      {
        name: "Smash Duplo Melt com Bacon",
        price: 36.5,
        description:
          "Dois smash de 90g com crostinha perfeita, fatias generosas de bacon crocante, cheddar duplo cremoso e maionese verde.",
        xp: 55,
        customAddons: ["Bacon Extra (+R$ 4,50)", "Cebola Crispy (+R$ 3,50)"],
        removals: ["Sem Maionese", "Sem Bacon"],
      },
    ],
  },

  japonesa: {
    id: "japonesa",
    label: "Culinária Japonesa & Sushi Bar",
    icon: "🍣",
    badge: "Frescor & Precisão",
    defaultTitle: "AlEx Sushi & Nikkei Experience",
    defaultDescription:
      "Sushis, sashimis e combinados contemporâneos feitos com salmão fresco de corte nobre, arroz shari perfeitamente temperado e técnica nipônica.",
    defaultSpecialties:
      "Combinados contemporâneos de salmão e atum, hot rolls crocantes, temakis em dobro e entradas maçaricadas trufadas",
    defaultKeyIngredients:
      "Salmão fresco corte premium, Atum fresco, Arroz shari temperado com vinagre de arroz, Cream cheese Philadelphia, Alga nori crocante, Molho tarê artesanal",
    defaultTargetTicket: "R$ 75 a R$ 130",
    defaultTargetMargin: "62%",
    defaultBusinessTone: "Elegante, minimalista, preciso, sofisticado e focado em frescor",
    defaultMarketFocus:
      "Jantares a dois, reuniões corporativas e clientes de alto poder aquisitivo que valorizam corte premium e embalagem impecável",
    marketInsights: [
      {
        metric: "Combinados Compartilhados",
        insight: "Combinados de 20 a 30 peças representam 64% da receita total de delivery oriental.",
        recommendation: "Destacar os combinados com fotos nítidas e detalhes de cada peça.",
      },
    ],
    sampleDishes: [
      {
        name: "Combinado Salmão Prime (24 Peças)",
        price: 89.9,
        description:
          "8 sashimis de salmão fresco, 4 uramakis especial com cream cheese, 4 niguiris maçaricados ao azeite trufado, 4 hossomakis e 4 joy salmão.",
        xp: 95,
        customAddons: [
          "Molho Tarê Extra (+R$ 4,00)",
          "Gengibre & Wasabi Extra (+R$ 3,50)",
          "Cream Cheese Extra (+R$ 5,00)",
        ],
        removals: ["Sem Maçaricar", "Sem Geleia de Pimenta", "Sem Cebolinha"],
      },
      {
        name: "Temaki Salmão Completo em Dobro",
        price: 48.9,
        description:
          "Nori crocante, cubos generosos de salmão fresco, toque suave de cream cheese e cebolinha verde fatiada fina.",
        xp: 50,
        customAddons: ["Salmão Extra (+R$ 9,00)", "Amêndoas Laminadas (+R$ 4,50)", "Azeite Trufado (+R$ 6,00)"],
        removals: ["Sem Arroz (Puro Peixe)", "Sem Cebolinha", "Sem Cream Cheese"],
      },
      {
        name: "Hot Roll Crocante com Tarê (10 Unidades)",
        price: 38.9,
        description:
          "Empanado artesanal e frito na hora com massa panko crocante, recheio de salmão e cream cheese, servido com tarê suave.",
        xp: 40,
        customAddons: ["Couve Crispy no Topo (+R$ 4,00)", "Tarê Especial (+R$ 3,00)"],
        removals: ["Sem Tarê", "Sem Gergelim"],
      },
    ],
  },

  marmitaria: {
    id: "marmitaria",
    label: "Marmitaria & Comida Brasileira Afetiva",
    icon: "🍲",
    badge: "Sabor Caseiro & Farto",
    defaultTitle: "Sabor de Casa & Cozinha Afetiva",
    defaultDescription:
      "Pratos executivos, marmitas caseiras fartas e clássicos da gastronomia brasileira com tempero natural de vó e ingredientes frescos do dia.",
    defaultSpecialties:
      "Pratos executivos com feijão fresco em caldo denso, parmegianas crocantes gratinadas, carnes grelhadas e feijoada completa",
    defaultKeyIngredients:
      "Arroz agulhinha soltinho, Feijão carioca com folha de louro, Filé mignon e frango selecionados, Molho de tomate artesanal da casa, Farofa na manteiga",
    defaultTargetTicket: "R$ 28 a R$ 48",
    defaultTargetMargin: "58%",
    defaultBusinessTone: "Afetuoso, acolhedor, generoso, caseiro e pontual",
    defaultMarketFocus:
      "Almoço diário de segunda a sexta, fidelização recorrente corporativa e combos de marmita semanal",
    marketInsights: [
      {
        metric: "Pico de Almoço Comercial",
        insight: "85% dos pedidos ocorrem entre 11h15 e 13h45 em dias úteis.",
        recommendation: "Garantir expedição ultra-rápida e opções de marmitas padrão executivo.",
      },
    ],
    sampleDishes: [
      {
        name: "Filé de Frango à Parmegiana Executivo",
        price: 36.9,
        description:
          "Peito de frango crocante empanado no panko, coberto com molho de tomate rústico e muçarela gratinada. Acompanha arroz, feijão e batatas fritas.",
        xp: 40,
        customAddons: ["Ovo Frito Caipira (+R$ 3,50)", "Queijo Parmesão Extra (+R$ 4,50)", "Farofa da Casa (+R$ 3,00)"],
        removals: ["Sem Feijão (Dobro de Arroz)", "Sem Batatas (Trocar por Salada)", "Molho à Parte"],
      },
      {
        name: "Feijoada Completa Tradicional",
        price: 44.9,
        description:
          "Feijoada rica com carnes nobres selecionadas (carne seca, lombo, costelinha e paio). Acompanha arroz branco, couve refogada no alho e farofa crocante.",
        xp: 50,
        customAddons: ["Torresmo Extra (+R$ 6,00)", "Vinagrete Especial (+R$ 3,00)", "Laranja Fatiada (+R$ 2,50)"],
        removals: ["Sem Paio", "Sem Couve", "Pouco Caldo"],
      },
      {
        name: "Bife Acebolado com Batata Frita",
        price: 34.9,
        description:
          "Bife bovino macio grelhado na chapa com cebolas douradas, arroz soltinho, feijão carioca saboroso e batatas fritas sequinhas.",
        xp: 35,
        customAddons: ["Ovo Estalado (+R$ 3,50)", "Farofa de Alho (+R$ 3,00)"],
        removals: ["Sem Cebola", "Batata Frita Trocar por Purê"],
      },
    ],
  },

  pastelaria: {
    id: "pastelaria",
    label: "Pastelaria Crocante & Frituras Gourmet",
    icon: "🥟",
    badge: "Massa Sequinha & Frita na Hora",
    defaultTitle: "Pastelaria Crocante & Salgados Nobres",
    defaultDescription:
      "Pastéis gigantes de massa sequinha e super crocante fritos na hora, recheios fartos e tradicionais, além de caldo de cana geladinho com limão.",
    defaultSpecialties: "Pastéis gigantes 30cm com recheios fartos, pastéis doces especiais e caldo de cana moído na hora",
    defaultKeyIngredients: "Massa artesanal fina crocante, Queijo muçarela derretido, Carne moída temperada com azeitonas, Catupiry original, Palmito nobre",
    defaultTargetTicket: "R$ 25 a R$ 45",
    defaultTargetMargin: "62%",
    defaultBusinessTone: "Descontraído, rápido, nostálgico e popular de qualidade",
    defaultMarketFocus: "Lanches da tarde, fins de semana e combos com caldo de cana e sucos naturais",
    marketInsights: [
      {
        metric: "Combo com Caldo de Cana",
        insight: "Oferecer pastel acompanhado de caldo de cana eleva a taxa de conversão em 28%.",
        recommendation: "Sugerir caldo de cana com limão como item adicional padrão.",
      },
    ],
    sampleDishes: [
      {
        name: "Pastel Especial de Carne com Ovo e Azeitona",
        price: 18.9,
        description: "Massa crocante sequinha recheada com carne moída bem temperada, ovo cozido picado e azeitonas pretas.",
        xp: 20,
        customAddons: ["Catupiry Extra (+R$ 4,50)", "Queijo Muçarela (+R$ 4,00)", "Bacon Picado (+R$ 3,50)"],
        removals: ["Sem Azeitona", "Sem Ovo"],
      },
      {
        name: "Pastel Quatro Queijos com Catupiry",
        price: 22.9,
        description: "Explosão de queijos: muçarela nobre, provolone, gorgonzola suave e Catupiry cremoso.",
        xp: 25,
        customAddons: ["Alho Frito (+R$ 2,50)", "Orégano Extra (+R$ 1,50)"],
        removals: ["Sem Gorgonzola"],
      },
      {
        name: "Combo Pastel Gigante + Caldo de Cana 500ml",
        price: 29.9,
        description: "Um pastel gigante de até 3 recheios à sua escolha acompanhado de 500ml de caldo de cana gelado com limão.",
        xp: 35,
        customAddons: ["Dobro de Recheio (+R$ 5,00)"],
        removals: ["Caldo de Cana Sem Limão"],
      },
    ],
  },

  acaiteria: {
    id: "acaiteria",
    label: "Açaiteria & Sobremesas Artesanais",
    icon: "🍧",
    badge: "Cremoso & Refrescante",
    defaultTitle: "Açaí do Bosque & Doces Gelados",
    defaultDescription:
      "Açaí puro de alta cremosidade batido no ponto perfeito, acompanhado de frutas frescas selecionadas, cremes nobres e camadas crocantes.",
    defaultSpecialties: "Bowls de açaí puro cremoso, barcas especiais para compartilhar, cremes de ninho, pistache e nutella",
    defaultKeyIngredients: "Açaí puro da Amazônia, Morangos frescos, Banana fatiada, Leite em pó Ninho, Nutella original, Granola artesanal",
    defaultTargetTicket: "R$ 25 a R$ 50",
    defaultTargetMargin: "65%",
    defaultBusinessTone: "Vibrante, refrescante, solar, doce e enérgico",
    defaultMarketFocus: "Dias quentes, período da tarde e noites de sobremesa com alto apelo visual no cardápio",
    marketInsights: [
      {
        metric: "Toppings Adicionais",
        insight: "Clientes costumam adicionar 2.3 adicionais por copo de açaí.",
        recommendation: "Disponibilizar complementos visíveis e toppings de alta margem.",
      },
    ],
    sampleDishes: [
      {
        name: "Bowl Tropical Açaí Supremo 500ml",
        price: 26.9,
        description: "500ml de açaí super cremoso batido, coberto com morangos frescos, banana fatiada, leite em pó Ninho e leite condensado.",
        xp: 30,
        customAddons: ["Nutella Pura (+R$ 5,00)", "Creme de Ninho Trufado (+R$ 4,50)", "Paçoca Rolha (+R$ 2,50)"],
        removals: ["Sem Banana", "Sem Leite Condensado", "Sem Granola"],
      },
      {
        name: "Barca Família Açaí Turbinado (1 Litro)",
        price: 58.9,
        description: "1 litro de açaí em barca especial montada para 3 pessoas, com 6 acompanhamentos generosos à sua escolha.",
        xp: 65,
        customAddons: ["Creme de Pistache Especial (+R$ 7,00)", "Morangos em Dobro (+R$ 6,00)"],
        removals: ["Sem Amendoim"],
      },
    ],
  },

  cafeteria: {
    id: "cafeteria",
    label: "Cafeteria & Padaria Artesanal",
    icon: "☕",
    badge: "Cafés Especiais & Fermentação Natural",
    defaultTitle: "Café & Afeto Torrefação Artesanal",
    defaultDescription:
      "Grãos de cafés especiais 100% arábica com torra fresca, métodos filtrados manuais, pães de fermentação natural e viennoiserie amanteigada.",
    defaultSpecialties: "Cafés espressos e lattes autorais, pães sourdough com fermentação natural, croissants amanteigados e toasts especiais",
    defaultKeyIngredients: "Café especial em grãos microlote, Pão sourdough artesanal, Manteiga francesa, Ovos caipiras, Queijo brie, Avocado fresco",
    defaultTargetTicket: "R$ 25 a R$ 55",
    defaultTargetMargin: "70%",
    defaultBusinessTone: "Charmoso, acolhedor, sofisticado, aromático e tranquilo",
    defaultMarketFocus: "Manhãs e tardes produtivas, reuniões de trabalho e café da manhã especial em casa",
    marketInsights: [
      {
        metric: "Combos Matinais",
        insight: "Combos com café quente + pão tostado lideram pedidos entre 7h30 e 10h30.",
        recommendation: "Criar combos matinais com desconto inteligente de 10% e entrega prioritária.",
      },
    ],
    sampleDishes: [
      {
        name: "Combo Latte Especial + Croissant Amanteigado",
        price: 28.5,
        description: "Café espresso duplo com leite vaporizado sedoso, acompanhado de croissant folhado de fermentação lenta amanteigado.",
        xp: 30,
        customAddons: ["Geleia de Frutas Vermelhas (+R$ 4,00)", "Queijo Gouda Derretido (+R$ 5,00)", "Shot de Caramelo (+R$ 3,00)"],
        removals: ["Leite de Aveia (Sem Lactose)", "Café Descafeinado"],
      },
      {
        name: "Toast de Avocado com Ovo Poché no Sourdough",
        price: 32.9,
        description: "Fatia espessa de pão sourdough tostado na manteiga, creme de avocado temperado com limão siciliano, ovo caipira poché e flocos de pimenta rosa.",
        xp: 35,
        customAddons: ["Bacon Crocante (+R$ 4,50)", "Salmão Defumado (+R$ 9,00)"],
        removals: ["Sem Pimenta", "Ovo Bem Cozido"],
      },
    ],
  },

  churrascaria: {
    id: "churrascaria",
    label: "Churrascaria & Cortes Nobres na Brasa",
    icon: "🥩",
    badge: "Carvão & Brasa Viva",
    defaultTitle: "Brasa & Lenha Cortes Nobres",
    defaultDescription:
      "Cortes de carnes nobres grelhados na brasa viva de carvão vegetal, espetos artesanais suculentos e guarnições clássicas de churrasco tradicional.",
    defaultSpecialties: "Picanha nobre na brasa, costela defumada no bafo, espetos artesanais e acompanhamentos de raiz",
    defaultKeyIngredients: "Picanha bovina premium, Sal grosso de parrilla, Queijo coalho com melaço, Farofa na manteiga de garrafa, Vinagrete rústico",
    defaultTargetTicket: "R$ 55 a R$ 110",
    defaultTargetMargin: "60%",
    defaultBusinessTone: "Robusto, caloroso, autêntico, farto e festivo",
    defaultMarketFocus: "Almoço e jantares de fim de semana, comemorações e refeições em família",
    marketInsights: [
      {
        metric: "Cortes para Compartilhar",
        insight: "Porções de 500g a 1kg com 3 guarnições têm a maior margem nominal do setor.",
        recommendation: "Destacar a picanha nobre para duas pessoas com guarnições inclusas.",
      },
    ],
    sampleDishes: [
      {
        name: "Picanha Nobre Fatiada na Brasa (500g)",
        price: 98.9,
        description: "Corte nobre de picanha maturada grelhada ao ponto na brasa. Acompanha arroz biro-biro, farofa de ovos na manteiga e vinagrete.",
        xp: 110,
        customAddons: ["Queijo Coalho Grelhado (+R$ 14,00)", "Mandioca Frita na Manteiga (+R$ 16,00)", "Pão de Alho Especial (+R$ 12,00)"],
        removals: ["Ponto Bem Passado", "Ponto Mal Passado", "Sem Alho no Arroz"],
      },
      {
        name: "Espeto de Contra-Filé com Farofa e Vinagrete",
        price: 24.9,
        description: "Espeto generoso de contra-filé macio assado na brasa, servido com porção de farofa crocante e vinagrete fresco.",
        xp: 25,
        customAddons: ["Molho Chimichurri (+R$ 3,50)", "Manteiga de Garrafa (+R$ 3,00)"],
        removals: ["Sem Vinagrete"],
      },
    ],
  },

  saudavel: {
    id: "saudavel",
    label: "Cozinha Saudável, Fit & Funcional",
    icon: "🥗",
    badge: "Natural & Nutritivo",
    defaultTitle: "Naturalis Cozinha Consciente",
    defaultDescription:
      "Pratos equilibrados, sem glúten e sem conservantes, preparados com ingredientes orgânicos, grãos nobres, proteínas magras e sucos funcionais.",
    defaultSpecialties: "Bowls proteicos coloridos, saladas fartas com molhos artesanais, wraps integrais e marmitas fit equilibradas",
    defaultKeyIngredients: "Quinoa real, Frango grelhado orgânico, Folhas verdes higienizadas, Castanhas e sementes, Azeite extravirgem, Molho de mostarda e mel",
    defaultTargetTicket: "R$ 35 a R$ 58",
    defaultTargetMargin: "64%",
    defaultBusinessTone: "Leve, transparente, consciente, equilibrado e revigorante",
    defaultMarketFocus: "Público fitness, rotina de trabalho saudável, almoços leves e consumidores com restrições alimentares",
    marketInsights: [
      {
        metric: "Transparência Nutricional",
        insight: "Informar calorias e macros nos pratos aumenta a conversão em 34% no público fitness.",
        recommendation: "Incluir dados de proteína e calorias na descrição de cada prato.",
      },
    ],
    sampleDishes: [
      {
        name: "Bowl Proteico de Quinoa com Frango & Avocado",
        price: 39.9,
        description: "Mix de quinoa tricolor, tiras de peito de frango marinado grelhado, avocado fatiado, tomate cereja, cenoura ralada e molho tahine.",
        xp: 45,
        customAddons: ["Ovo Cozido Caipira (+R$ 3,50)", "Mix de Sementes Tostadas (+R$ 3,00)", "Frango Extra (+R$ 7,00)"],
        removals: ["Sem Molho", "Sem Tomate", "Trocar Frango por Tofu Grelhado"],
      },
      {
        name: "Wrap Integral de Salmão com Cream Cheese Light",
        price: 36.9,
        description: "Massa 100% integral fina, recheada com lascas de salmão fresco assado, cream cheese light, rúcula e azeite de ervas finas.",
        xp: 40,
        customAddons: ["Chips de Batata Doce Assada (+R$ 6,00)", "Suco Verde Detox (+R$ 12,00)"],
        removals: ["Sem Rúcula", "Massa Tradicional"],
      },
    ],
  },

  outro: {
    id: "outro",
    label: "Gastronomia Personalizada & Especialidades",
    icon: "✨",
    badge: "Conceito Único",
    defaultTitle: "Experiência Gastronômica Personalizada",
    defaultDescription:
      "Cardápio exclusivo construído sob medida com ingredientes selecionados e receitas originais da casa. Peça do seu jeito e acumule pontos!",
    defaultSpecialties: "Pratos especiais desenvolvidos pelo chef com receitas autorais e atendimento exclusivo",
    defaultKeyIngredients: "Ingredientes frescos de alta qualidade selecionados diariamente no mercado local",
    defaultTargetTicket: "R$ 40 a R$ 80",
    defaultTargetMargin: "65%",
    defaultBusinessTone: "Autoral, sofisticado, exclusivo e focado em excelência",
    defaultMarketFocus: "Público fidelizado que busca pratos diferenciados e atendimento ágil",
    marketInsights: [
      {
        metric: "Exclusividade",
        insight: "Pratos de assinatura com receitas exclusivas geram maior retenção de clientes.",
        recommendation: "Destacar pratos autorais da casa no topo do menu.",
      },
    ],
    sampleDishes: [
      {
        name: "Prato Especial da Casa do Chef",
        price: 49.9,
        description: "Nossa receita autoral preparada com os melhores insumos do dia, acompanhada de guarnições artesanais.",
        xp: 55,
        customAddons: ["Acompanhamento Especial (+R$ 6,00)", "Molho da Casa (+R$ 3,50)"],
        removals: ["Sem Pimenta", "Sem Cebola"],
      },
      {
        name: "Combo Degustação Especial",
        price: 79.9,
        description: "Seleção com os itens mais pedidos da nossa cozinha para uma experiência gastronômica completa.",
        xp: 85,
        customAddons: ["Bebida Harmonizada (+R$ 9,00)"],
        removals: [],
      },
    ],
  },
};

/**
 * Detecta o segmento de negócio a partir do nome da loja, proposta ou palavras-chave.
 * Impede que uma pizzaria gere hambúrgueres!
 */
export function detectBusinessSegment(text: string): BusinessSegmentId {
  if (!text) return "outro";
  const normalized = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (
    normalized.includes("pizza") ||
    normalized.includes("pizzaria") ||
    normalized.includes("forneria") ||
    normalized.includes("forno a lenha") ||
    normalized.includes("margherita") ||
    normalized.includes("calabresa") ||
    normalized.includes("napoletana")
  ) {
    return "pizzaria";
  }

  if (
    normalized.includes("burger") ||
    normalized.includes("hamburg") ||
    normalized.includes("smash") ||
    normalized.includes("angus") ||
    normalized.includes("bacon") ||
    normalized.includes("cheddar")
  ) {
    return "hamburgueria";
  }

  if (
    normalized.includes("sushi") ||
    normalized.includes("japones") ||
    normalized.includes("temaki") ||
    normalized.includes("sashimi") ||
    normalized.includes("poke") ||
    normalized.includes("salmao") ||
    normalized.includes("oriental")
  ) {
    return "japonesa";
  }

  if (
    normalized.includes("marmita") ||
    normalized.includes("executivo") ||
    normalized.includes("parmegiana") ||
    normalized.includes("feijoada") ||
    normalized.includes("caseira") ||
    normalized.includes("almoco") ||
    normalized.includes("prato feito") ||
    normalized.includes("pf ")
  ) {
    return "marmitaria";
  }

  if (
    normalized.includes("pastel") ||
    normalized.includes("pastelaria") ||
    normalized.includes("caldo de cana")
  ) {
    return "pastelaria";
  }

  if (
    normalized.includes("acai") ||
    normalized.includes("acaiteria") ||
    normalized.includes("sorvete") ||
    normalized.includes("gelato") ||
    normalized.includes("sobremesa")
  ) {
    return "acaiteria";
  }

  if (
    normalized.includes("cafe") ||
    normalized.includes("cafeteria") ||
    normalized.includes("padaria") ||
    normalized.includes("croissant") ||
    normalized.includes("cappuccino")
  ) {
    return "cafeteria";
  }

  if (
    normalized.includes("churrasco") ||
    normalized.includes("churrascaria") ||
    normalized.includes("espeto") ||
    normalized.includes("picanha") ||
    normalized.includes("brasa") ||
    normalized.includes("parrilla")
  ) {
    return "churrascaria";
  }

  if (
    normalized.includes("fit") ||
    normalized.includes("saudavel") ||
    normalized.includes("vegano") ||
    normalized.includes("vegetariano") ||
    normalized.includes("salada") ||
    normalized.includes("quinoa") ||
    normalized.includes("funcional")
  ) {
    return "saudavel";
  }

  return "outro";
}

/**
 * Construtor inteligente do AIex: sintetiza o cardápio digital profissional com base no segmento e no briefing da AIia.
 */
export function buildSegmentAwareMenu(params: {
  segmentId?: BusinessSegmentId | string;
  cuisineType?: string;
  targetTicket?: string;
  targetMargin?: string;
  keyIngredients?: string;
  specialties?: string;
  storeName?: string;
}) {
  const derivedSegment =
    params.segmentId && params.segmentId in BUSINESS_SEGMENTS
      ? (params.segmentId as BusinessSegmentId)
      : detectBusinessSegment(
          `${params.cuisineType || ""} ${params.specialties || ""} ${params.storeName || ""}`
        );

  const profile = BUSINESS_SEGMENTS[derivedSegment] || BUSINESS_SEGMENTS.outro;

  // Customiza o título se informado nome da loja
  let title = profile.defaultTitle;
  if (params.storeName && params.storeName.trim().length > 2) {
    title = `${params.storeName.trim()} · ${profile.label.split("&")[0].trim()}`;
  }

  // Descrição refinada
  let description = profile.defaultDescription;
  if (params.specialties && params.specialties.trim().length > 5) {
    description = `${params.specialties.trim()}. Monte do seu jeito com ingredientes selecionados!`;
  }

  // Cor de destaque harmonizada com o segmento
  const ACCENT_COLORS: Record<BusinessSegmentId, string> = {
    pizzaria: "#DC2626", // Vermelho italiano vibrante
    hamburgueria: "#D97706", // Âmbar defumado
    japonesa: "#E11D48", // Rosa oriental / Carmim
    marmitaria: "#16A34A", // Verde natural caseiro
    pastelaria: "#EA580C", // Laranja frito
    acaiteria: "#7C3AED", // Roxo açaí
    cafeteria: "#78350F", // Marrom café arábica
    churrascaria: "#B91C1C", // Vermelho brasa viva
    saudavel: "#059669", // Verde folha fresco
    outro: "#4F46E5", // Índigo sofisticado
  };

  const accentColor = ACCENT_COLORS[derivedSegment] || "#0071E3";

  // Adaptação dos itens do cardápio: se o usuário informou ingredientes-chave, AIex injeta nos pratos
  const items = profile.sampleDishes.map((dish, idx) => {
    // Se o usuário deu ingredientes específicos e é o primeiro prato (carro-chefe), adiciona no descritivo
    let dishDesc = dish.description;
    if (idx === 0 && params.keyIngredients && params.keyIngredients.trim().length > 4) {
      dishDesc = `${dish.description} Feito com: ${params.keyIngredients.trim()}.`;
    }

    return {
      name: dish.name,
      price: dish.price,
      description: dishDesc,
      xp: dish.xp,
      customAddons: dish.customAddons,
      removals: dish.removals,
    };
  });

  return {
    segment: derivedSegment,
    title,
    description,
    accentColor,
    items,
  };
}
