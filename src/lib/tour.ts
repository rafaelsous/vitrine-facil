/**
 * Tour guiado por tela (primeira visita) — conteúdo e persistência.
 *
 * Desenho aprovado em 2026-12-24 (desenho-tour.md): na primeira
 * visita a cada aba, no máximo 4 passos curtos em português simples,
 * sempre pulável, revisitável em Conta → Ajuda. Só conta nova vê;
 * conta existente na atualização é marcada como vista em silêncio.
 *
 * Persistência só no aparelho, por usuário (não por loja):
 * `vitrine-facil-tour-v1-<userId>` no AsyncStorage. Como saber se a
 * conta é nova sem servidor: o cadastro grava o registro do tour
 * (telas não vistas) ao criar a conta; quem entra sem registro é
 * conta que já existia antes do tour (ou trocou de aparelho) e é
 * marcado como visto em silêncio, sem interrupção. "Rever o tour"
 * limpa as marcas e recomeça pelo Início, seguindo a ordem das
 * abas até a Conta.
 */
import AsyncStorage from "@react-native-async-storage/async-storage";

export type TourScreen = "inicio" | "produtos" | "vendas" | "clientes" | "financeiro" | "conta";

export const TOUR_SCREENS: TourScreen[] = [
  "inicio",
  "produtos",
  "vendas",
  "clientes",
  "financeiro",
  "conta",
];

/** Nome de cada aba na navegação, na mesma ordem das abas do app. */
export const TOUR_TAB_NAMES: Record<TourScreen, string> = {
  inicio: "Início",
  produtos: "Produtos",
  vendas: "Vendas",
  clientes: "Clientes",
  financeiro: "Financeiro",
  conta: "Conta",
};

/** Próxima tela na ordem das abas; `null` depois da Conta. */
export function nextTourScreen(screen: TourScreen): TourScreen | null {
  const index = TOUR_SCREENS.indexOf(screen);
  return TOUR_SCREENS[index + 1] ?? null;
}

export type TourStep = { title: string; text: string };

/** Textos exatos aprovados no desenho (máx. 4 passos por tela). */
export const TOUR_STEPS: Record<TourScreen, TourStep[]> = {
  inicio: [
    {
      title: "Seu mês num olhar",
      text: "Aqui você vê quanto entrou, quanto saiu e o saldo do mês.",
    },
    {
      title: "Esconda os valores",
      text: "Toque no olho para esconder os valores quando alguém estiver por perto.",
    },
    {
      title: "Quem ainda deve",
      text: "Este card soma as vendas a prazo em aberto. Toque para ver quem deve e o que já venceu.",
    },
    {
      title: "Dinheiro parado em estoque",
      text: "Aqui aparece quanto você tem investido em mercadorias e quanto elas podem virar em venda.",
    },
  ],
  produtos: [
    {
      title: "Cadastre com tamanhos e fotos",
      text: "Um produto pode ter vários tamanhos, cada um com seu estoque, e até 5 fotos.",
    },
    {
      title: "Ache rápido",
      text: "Busque pelo nome ou pelo código de barras e filtre quem está acabando ou esgotado.",
    },
    {
      title: "Toque para ver e compartilhar",
      text: "Nos detalhes você compartilha o produto no WhatsApp com foto e preço, pronto para enviar.",
    },
    {
      title: "Quanto tem em mercadoria",
      text: "Este resumo mostra o total investido no estoque e o potencial de venda.",
    },
  ],
  vendas: [
    {
      title: "Venda com vários itens",
      text: "Toque nos produtos para montar a venda; dá para vender várias peças de uma vez.",
    },
    {
      title: "Leia o código de barras",
      text: 'Na tela da venda, "Ler código" usa a câmera e adiciona o produto na hora, um atrás do outro.',
    },
    {
      title: "Venda a prazo sob controle",
      text: "Venda a prazo tem vencimento e você registra cada pagamento recebido, parcial ou total.",
    },
    {
      title: "Recibo em PDF",
      text: "Tocando numa venda, você compartilha o recibo em PDF pelo WhatsApp.",
    },
  ],
  clientes: [
    {
      title: "Suas clientes guardadas",
      text: "Cadastre nome e WhatsApp para não depender da agenda do celular.",
    },
    {
      title: "Histórico de cada cliente",
      text: "Tocando numa cliente, você vê o que ela comprou, quanto gastou e o que ela mais compra.",
    },
    {
      title: "Quem deve, sem caderno",
      text: "Se ela comprou a prazo, o valor que falta aparece aqui e no Início.",
    },
  ],
  financeiro: [
    {
      title: "Entradas e saídas do mês",
      text: "Vendas e pagamentos entram sozinhos aqui quando você registra.",
    },
    {
      title: "Lance o que sai do bolso",
      text: "Frete, sacola, gasolina: registre a despesa para o saldo ser de verdade.",
    },
    {
      title: "Veja um período",
      text: "Filtre por datas e por entrada ou saída para conferir uma semana ou um mês.",
    },
    {
      title: "Total do que você filtrou",
      text: "Esta faixa soma tudo que está no filtro, mesmo o que ainda não rolou na tela.",
    },
  ],
  conta: [
    {
      title: "Mais de uma loja",
      text: "Você pode ter outra loja no mesmo cadastro e trocar entre elas aqui.",
    },
    {
      title: "Sua vitrine no WhatsApp",
      text: "Ligue o catálogo e envie um link: a cliente vê produtos, preços e tamanhos e pede pelo WhatsApp, sem instalar nada. Precisa de conexão para ligar.",
    },
    {
      title: "Seus dados em planilha",
      text: "Exporte produtos, clientes, vendas e financeiro em arquivo para abrir no Excel ou guardar.",
    },
    {
      title: "Precisou, reveja",
      text: "Aqui em Ajuda você revê estas dicas quando quiser.",
    },
  ],
};

export type TourScreenState = "vista" | "pulada";
export type TourState = Partial<Record<TourScreen, TourScreenState>>;

export function tourStorageKey(userId: string): string {
  return `vitrine-facil-tour-v1-${userId}`;
}

function tourReplayStorageKey(userId: string): string {
  return `${tourStorageKey(userId)}-replay`;
}

/** Lê o registro; `null` = sem registro (conta anterior ao tour). */
export async function loadTourState(userId: string): Promise<TourState | null> {
  try {
    const raw = await AsyncStorage.getItem(tourStorageKey(userId));
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return {};
    const state: TourState = {};
    for (const screen of TOUR_SCREENS) {
      const value = (parsed as Record<string, unknown>)[screen];
      if (value === "vista" || value === "pulada") state[screen] = value;
    }
    return state;
  } catch {
    return {};
  }
}

export async function saveTourState(userId: string, state: TourState): Promise<void> {
  try {
    await AsyncStorage.setItem(tourStorageKey(userId), JSON.stringify(state));
  } catch {
    // Tour é ajuda, não dado da loja: falhar ao gravar não pode
    // quebrar a tela. Na pior hipótese, a dica reaparece.
  }
}

/** Conta nova: registro nasce com todas as telas não vistas. */
export async function initializeTourForNewAccount(userId: string): Promise<void> {
  await saveTourState(userId, {});
  await clearTourReplay(userId);
}

/** Conta existente na atualização: todas vistas, em silêncio. */
export function allTourScreensSeen(): TourState {
  return Object.fromEntries(TOUR_SCREENS.map((screen) => [screen, "vista"])) as TourState;
}

export async function markTourScreen(
  userId: string,
  screen: TourScreen,
  mark: TourScreenState,
): Promise<void> {
  const state = (await loadTourState(userId)) ?? {};
  state[screen] = mark;
  await saveTourState(userId, state);
}

/** "Pular tudo": marca todas as telas como puladas. */
export async function skipAllTourScreens(userId: string): Promise<void> {
  const state = Object.fromEntries(TOUR_SCREENS.map((screen) => [screen, "pulada"])) as TourState;
  await saveTourState(userId, state);
  await clearTourReplay(userId);
}

/** "Rever o tour": limpa as marcas, mantendo o registro. */
export async function resetTour(userId: string): Promise<void> {
  await saveTourState(userId, {});
  await clearTourReplay(userId);
}

/**
 * Revisão guiada ("Rever o tour das telas"): começa no Início e
 * segue a ordem das abas. O marcador guarda a tela atual da revisão
 * para, ao concluir ou pular uma tela, abrir a próxima sozinho —
 * sem isso, rever a partir da Conta abria o tour na própria Conta.
 * Fora da revisão (conta nova explorando), nada navega sozinho.
 */
export async function startTourReplay(userId: string): Promise<void> {
  await saveTourState(userId, {});
  await setTourReplayScreen(userId, "inicio");
}

export async function loadTourReplayScreen(userId: string): Promise<TourScreen | null> {
  try {
    const raw = await AsyncStorage.getItem(tourReplayStorageKey(userId));
    return TOUR_SCREENS.includes(raw as TourScreen) ? (raw as TourScreen) : null;
  } catch {
    return null;
  }
}

export async function setTourReplayScreen(
  userId: string,
  screen: TourScreen | null,
): Promise<void> {
  try {
    if (screen === null) await AsyncStorage.removeItem(tourReplayStorageKey(userId));
    else await AsyncStorage.setItem(tourReplayStorageKey(userId), screen);
  } catch {
    // Idem saveTourState: ajuda nunca quebra a tela.
  }
}

export async function clearTourReplay(userId: string): Promise<void> {
  await setTourReplayScreen(userId, null);
}
