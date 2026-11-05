import { GoogleAuthService } from "../auth/GoogleAuthService";

export type AdminDeployAction =
  | "start"
  | "stop"
  | "status"
  | "install"
  | "rebuild"
  | "tunnel"
  | "doctor"
  | "prepare"
  | "prepare-install"
  | "logs"
  | "images"
  | "host"
  | "admin-agent";

export interface AdminDeployJob {
  id: string;
  action: AdminDeployAction;
  target: string;
  status: "RUNNING" | "SUCCEEDED" | "FAILED";
  output: string;
  startedAt: string;
  finishedAt: string | null;
  exitCode: number | null;
}

const AGENT_URL = (import.meta.env.VITE_ADMIN_AGENT_URL || "http://127.0.0.1:8765").replace(/\/+$/, "");

function headers(): Record<string, string> {
  const user = GoogleAuthService.getCurrentUser();
  if (!user?.isAdmin || !user.googleToken) {
    throw new Error("Autentique-se como administrador para usar o executor local.");
  }
  return {
    Authorization: `Bearer ${user.googleToken}`,
    "Content-Type": "application/json",
  };
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${AGENT_URL}${path}`, {
      ...init,
      headers: { ...headers(), ...init.headers },
      cache: "no-store",
    });
  } catch {
    throw new Error("Executor local indisponível. Inicie com ./scripts/deploy.sh admin-agent start nesta máquina.");
  }
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(`O executor local retornou uma resposta inválida (${response.status}).`);
  }
  if (!response.ok) {
    const body = typeof result === "object" && result !== null
      ? result as Record<string, unknown>
      : {};
    const message = typeof body.message === "string" ? body.message : `Falha no executor local (${response.status}).`;
    throw new Error(message);
  }
  return result as T;
}

export class LocalDeployAgentService {
  static async startAction(
    action: AdminDeployAction,
    target?: string,
    confirmed = false,
  ): Promise<AdminDeployJob> {
    return request<AdminDeployJob>("/api/jobs", {
      method: "POST",
      body: JSON.stringify({ action, target, confirmed }),
    });
  }

  static async getJob(jobId: string): Promise<AdminDeployJob> {
    return request<AdminDeployJob>(`/api/jobs/${encodeURIComponent(jobId)}`);
  }

  static async sendInput(jobId: string, line: string): Promise<void> {
    await request<{ accepted: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}/input`, {
      method: "POST",
      body: JSON.stringify({ line }),
    });
  }

  static async cancelJob(jobId: string): Promise<void> {
    await request<{ accepted: boolean }>(`/api/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: "POST",
      body: JSON.stringify({}),
    });
  }
}
