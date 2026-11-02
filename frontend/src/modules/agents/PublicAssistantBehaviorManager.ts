import { RequestSigner } from "../../core/crypto/RequestSigner";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { tenantApiUrl, readApiResponse } from "../../core/net/ApiClient";

export interface PublicAssistantBehavior {
  agent_id: string;
  personality: string;
  policies: string;
  knowledge_base: string;
  published: boolean;
  published_at: string | null;
}

export interface PublicAssistantBehaviorDraft {
  agent_id: string;
  personality: string;
  policies: string;
  knowledge_base: string;
}

export class PublicAssistantBehaviorManager {
  public static async get(): Promise<PublicAssistantBehavior> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, "/public-assistant"),
      { headers }
    );
    return readApiResponse<PublicAssistantBehavior>(response);
  }

  public static async save(draft: PublicAssistantBehaviorDraft): Promise<PublicAssistantBehavior> {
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

  public static async test(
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

  public static async publish(): Promise<PublicAssistantBehavior> {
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

  private static requireSession() {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. Importe o back-conf da loja matriz.");
    return session;
  }
}
