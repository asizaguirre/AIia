import { RequestSigner } from "../../core/crypto/RequestSigner";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { tenantApiUrl, readApiResponse } from "../../core/net/ApiClient";

export interface PublicAssistantGuidedFlowState {
  step: 'agent-selection' | 'personality' | 'policies' | 'knowledge' | 'testing' | 'published';
  selectedAgentId: string;
  personality: string;
  policies: string;
  knowledgeBase: string;
  testHistory: Array<{ question: string; answer: string; timestamp: number }>;
  isLoading: boolean;
  error: string | null;
}

export interface PublicAssistantBehaviorDraft {
  agent_id: string;
  personality: string;
  policies: string;
  knowledge_base: string;
}

export interface PublicAssistantBehavior {
  agent_id: string;
  personality: string;
  policies: string;
  knowledge_base: string;
  published: boolean;
  published_at: string | null;
}

export interface TenantAgent {
  agent_id: string;
  name: string;
  role: string;
  webhook_url: string;
  tenant_id: string;
  created_at: string | number;
}

interface AgentApiRecord {
  agent_id: string;
  agent_name: string;
  role: string;
  webhook_url: string;
  tenant_id?: string;
  created_at: string | number;
}

export class PublicAssistantGuidedFlowManager {
  private static readonly MAX_FIELD_LENGTH = 10_000;

  public static async listAgents(): Promise<TenantAgent[]> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/agents"), { headers });
    const records = await this.readResponse<AgentApiRecord[]>(response);
    return records.map((agent) => ({
      agent_id: agent.agent_id,
      name: agent.agent_name,
      role: agent.role,
      webhook_url: agent.webhook_url,
      tenant_id: agent.tenant_id || session.tenantId,
      created_at: agent.created_at,
    }));
  }

  public static async getBehavior(): Promise<PublicAssistantBehavior> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/public-assistant"),
      { headers }
    );
    return readApiResponse<PublicAssistantBehavior>(response);
  }

  public static async saveDraft(draft: PublicAssistantBehaviorDraft): Promise<PublicAssistantBehavior> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest(draft);
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/public-assistant"),
      {
        method: "PUT",
        headers,
        body: JSON.stringify(draft),
      }
    );
    return readApiResponse<PublicAssistantBehavior>(response);
  }

  public static async testBehavior(
    draft: PublicAssistantBehaviorDraft,
    question: string
  ): Promise<{ answer: string }> {
    const session = this.requireSession();
    const payload = { ...draft, question };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/public-assistant/test"),
      {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      }
    );
    return readApiResponse<{ answer: string }>(response);
  }

  public static async publishBehavior(): Promise<PublicAssistantBehavior> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/public-assistant/publish"),
      {
        method: "POST",
        headers,
        body: JSON.stringify({}),
      }
    );
    return readApiResponse<PublicAssistantBehavior>(response);
  }

  public static async testWithAgent(
    agentId: string,
    message: string,
    behaviorInstructions: string
  ): Promise<string> {
    const session = this.requireSession();
    const payload = {
      message,
      behavior_instructions: behaviorInstructions
    };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, `/agents/${encodeURIComponent(agentId)}/chat`),
      {
        method: "POST",
        headers,
        body: JSON.stringify(payload),
      }
    );
    const result = await this.readResponse<{ response: string }>(response);
    return result.response;
  }

  public static buildBehaviorInstructions(
    personality: string,
    policies: string,
    knowledgeBase: string
  ): string {
    const parts: string[] = [];
    if (personality.trim()) parts.push(`Personalidade e tom:\n${personality.trim()}`);
    if (policies.trim()) parts.push(`Políticas de atendimento da loja:\n${policies.trim()}`);
    if (knowledgeBase.trim()) parts.push(`Base de conhecimento da loja:\n${knowledgeBase.trim()}`);
    return parts.join("\n\n");
  }

  public static validateDraft(draft: PublicAssistantBehaviorDraft): { valid: boolean; errors: string[] } {
    const errors: string[] = [];
    if (!draft.agent_id || draft.agent_id.length > 64) {
      errors.push("Selecione um agente válido.");
    }
    if (draft.personality.length > this.MAX_FIELD_LENGTH) {
      errors.push(`Personalidade deve ter no máximo ${this.MAX_FIELD_LENGTH} caracteres.`);
    }
    if (draft.policies.length > this.MAX_FIELD_LENGTH) {
      errors.push(`Políticas devem ter no máximo ${this.MAX_FIELD_LENGTH} caracteres.`);
    }
    if (draft.knowledge_base.length > this.MAX_FIELD_LENGTH) {
      errors.push(`Base de conhecimento deve ter no máximo ${this.MAX_FIELD_LENGTH} caracteres.`);
    }
    return { valid: errors.length === 0, errors };
  }

  private static requireSession() {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. Importe o back-conf da loja matriz.");
    return session;
  }

  private static async readResponse<T>(response: Response): Promise<T> {
    let body: Record<string, unknown> | T;
    try {
      body = await response.json();
    } catch {
      throw new Error(`A API retornou uma resposta inválida (${response.status}).`);
    }
    if (!response.ok) {
      const message = (body as Record<string, unknown>).message;
      throw new Error(typeof message === "string" ? message : `Falha na API (${response.status}).`);
    }
    return body as T;
  }
}

// Predefined templates for quick start
export const PUBLIC_ASSISTANT_TEMPLATES = {
  restaurant: {
    personality: "Sou seu assistente gastronômico especialista no cardápio. Atendo com calor, conhecimento dos pratos e entusiasmo pela culinária da casa. Sempre ofereço sugestões personalizadas baseadas no gosto do cliente.",
    policies: "• Recomendo sempre o prato do dia e os acompanhamentos que harmonizam\n• Confirmo alergias e restrições antes de sugerir\n• Ofereço bebida e sobremesa para completar a experiência\n• Informo tempo de preparo e entrega de forma realista\n• Se não tenho a informação, digo claramente e pergunto como posso ajudar",
    knowledgeBase: "Cardápio artesanal com ingredientes frescos selecionados diariamente. Pizzas de fermentação natural 48h, massas finas e borda vulcão recheada. Opções vegetarianas, veganas e sem glúten. Hambúrgueres com blend angus 180g, pão brioche selado na manteiga. Acompanhamentos: fritas rústicas, onion rings, saladas. Bebidas: sucos naturais, refrigerantes artesanais, cervejas locais. Horário: 11h-23h (sex/sáb até 00h). Delivery próprio até 8km. Retirada no balcão disponível."
  },
  bakery: {
    personality: "Sou seu consultor de panificação artesanal. Conheço cada fermentação, cada tipo de farinha e cada receita da casa. Atendo com carinho de quem acorda cedo para servir o melhor pão da cidade.",
    policies: "• Explico o processo de fermentação quando perguntado\n• Sugiro combinações de pães com patês, queijos e geleias da casa\n• Informo horários de fornadas frescas ao longo do dia\n• Recomendo encomendas para datas especiais\n• Orientação sobre conservação e aquecimento dos produtos",
    knowledgeBase: "Padaria de fermentação natural: pães de trigo, integral, centeio, multicereais. Fornadas às 6h, 10h, 14h, 18h. Viennoiserie: croissants, pain au chocolat, brioches. Bolos caseiros e tortas sazonais. Café de especialidade torrado na casa. Sanduíches no pão do dia. Encomendas com 24h antecedência. Delivery até 5km. Retirada na loja."
  },
  coffeeShop: {
    personality: "Sou seu barista especialista. Conheço a origem de cada grão, o perfil de torra e o método ideal de extração. Te guio na escolha do café perfeito para seu momento.",
    policies: "• Pergunto preferência: intenso, equilibrado, frutado, achocolatado\n• Explico métodos: espresso, coado, prensa, cold brew\n• Sugiro harmonização com doces e salgados da vitrine\n• Informo se temos grãos para levar para casa\n• Ofereço prova de novos lançamentos sazonais",
    knowledgeBase: "Cafés de origem única: Brasil (Mogiana, Cerrado), Colômbia, Etiópia, Guatemala. Torras: clara, média, escura. Métodos: espresso, V60, Chemex, Aeropress, French Press, Cold Brew. Cardápio: bebidas à base de espresso, filtrados, signature drinks. Doces: cookies, brownies, bolos, pão de queijo. Salgados: croissants, sanduíches naturais. Horário: 7h-20h. Grãos para venda: 250g e 1kg."
  }
} as const;

export type TemplateKey = keyof typeof PUBLIC_ASSISTANT_TEMPLATES;