import { RequestSigner } from "../../core/crypto/RequestSigner";
import { BackConfManager } from "../../core/crypto/BackConfManager";
import { tenantApiUrl } from "../../core/net/ApiClient";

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

export class TenantAgentsManager {
  public static async listMyAgents(): Promise<TenantAgent[]> {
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

  public static async createAgent(name: string, role: string, webhookUrl: string): Promise<TenantAgent> {
    const session = this.requireSession();
    const payload = {
      agent_name: name.trim(),
      role: role.trim(),
      webhook_url: webhookUrl.trim(),
    };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, "/agents"), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const created = await this.readResponse<{ agent_id: string; agent_name: string }>(response);
    return {
      agent_id: created.agent_id,
      name: created.agent_name,
      role: payload.role,
      webhook_url: payload.webhook_url,
      tenant_id: session.tenantId,
      created_at: Date.now(),
    };
  }

  public static async executeAgent(agentId: string, message: string): Promise<string> {
    const session = this.requireSession();
    const payload = { message };
    const headers = await RequestSigner.signRequest(payload);
    const response = await fetch(tenantApiUrl(session.primaryEndpoint, `/agents/${encodeURIComponent(agentId)}/chat`), {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
    });
    const result = await this.readResponse<{ response: string }>(response);
    return result.response;
  }

  public static async deleteAgent(agentId: string): Promise<void> {
    const session = this.requireSession();
    const headers = await RequestSigner.signRequest({});
    const response = await fetch(
      tenantApiUrl(session.primaryEndpoint, `/agents/${encodeURIComponent(agentId)}`),
      { method: "DELETE", headers }
    );
    if (response.status === 204) return;
    await this.readResponse(response);
  }

  private static requireSession() {
    const session = BackConfManager.getActiveSession();
    if (!session) throw new Error("Sessão inativa. Importe o back-conf.");
    return session;
  }

  private static async readResponse<T>(response: Response): Promise<T> {
    let body: Record<string, unknown> | T;
    try {
      body = await response.json();
    } catch {
      throw new Error(`A API de agentes retornou uma resposta inválida (${response.status}).`);
    }
    if (!response.ok) {
      const message = (body as Record<string, unknown>).message;
      throw new Error(typeof message === "string" ? message : `Falha na API de agentes (${response.status}).`);
    }
    return body as T;
  }
}
