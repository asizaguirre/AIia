import { GoogleAuthService } from "../auth/GoogleAuthService";
import { apiUrl, readApiResponse } from "../net/ApiClient";

export interface AdminUserAccess {
  id: string;
  email: string;
  name: string;
  createdAt: number;
}

export interface AdminAccessRequest {
  id: string;
  email: string;
  name: string;
  status: string;
  createdAt: number;
}

export interface AdminBusinessRegistration {
  protocol: string;
  business_name: string;
  owner_email: string;
  owner_name: string;
  segment: string;
  tier_requested: string;
  status: string;
  submitted_at: number;
}

function authHeaders(): Record<string, string> {
  const user = GoogleAuthService.getCurrentUser();
  if (!user?.isAdmin || !user.googleToken) {
    throw new Error("Autentique-se como administrador para gerenciar acessos.");
  }
  return { Authorization: `Bearer ${user.googleToken}` };
}

function adminQuery(): string {
  const user = GoogleAuthService.getCurrentUser();
  if (!user?.isAdmin) throw new Error("Acesso exclusivo para administradores.");
  return `adminEmail=${encodeURIComponent(user.email)}`;
}

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(apiUrl(path), {
    headers: authHeaders(),
    cache: "no-store",
  });
  return readApiResponse<T>(response);
}

async function postJson<T>(path: string, body: Record<string, string> = {}): Promise<T> {
  const response = await fetch(apiUrl(path), {
    method: "POST",
    headers: { ...authHeaders(), "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return readApiResponse<T>(response);
}

export class AdminAccessService {
  private static base = "/api/admin";

  static getUsers(): Promise<AdminUserAccess[]> {
    return getJson(`${this.base}/users?${adminQuery()}`);
  }

  static getRequests(): Promise<AdminAccessRequest[]> {
    return getJson(`${this.base}/requests?${adminQuery()}`);
  }

  static getPendingBusinesses(): Promise<AdminBusinessRegistration[]> {
    return getJson(`${this.base}/business/pending`);
  }

  static addUser(email: string, name: string): Promise<AdminUserAccess> {
    return postJson(`${this.base}/users?${adminQuery()}`, { email, name });
  }

  static approveRequest(requestId: string): Promise<AdminUserAccess> {
    return postJson(`${this.base}/requests/${encodeURIComponent(requestId)}/approve?${adminQuery()}`);
  }

  static rejectRequest(requestId: string): Promise<void> {
    return this.delete(`/requests/${encodeURIComponent(requestId)}?${adminQuery()}`);
  }

  static approveBusiness(protocol: string): Promise<void> {
    return postJson(`${this.base}/business/${encodeURIComponent(protocol)}/approve`);
  }

  static rejectBusiness(protocol: string): Promise<void> {
    return postJson(`${this.base}/business/${encodeURIComponent(protocol)}/reject`);
  }

  static revokeUser(userId: string): Promise<void> {
    return this.delete(`/users/${encodeURIComponent(userId)}?${adminQuery()}`);
  }

  private static async delete(path: string): Promise<void> {
    const response = await fetch(apiUrl(`${this.base}${path}`), {
      method: "DELETE",
      headers: authHeaders(),
    });
    if (response.status === 204) return;
    await readApiResponse(response);
  }
}
