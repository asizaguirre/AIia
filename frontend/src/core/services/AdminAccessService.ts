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

export interface AdminBranch {
  branchId: string;
  name: string;
  slug: string;
  title: string;
  description: string;
  pickupAddress: string;
  pickupNeighborhood: string;
  pickupCity: string;
  pickupState: string;
  pickupCep: string;
  pickupNotes: string;
  businessSegment: string;
  businessSegmentOther: string;
  specialties: string;
  keyIngredients: string;
  targetAudience: string;
  targetTicket: number | null;
  targetMargin: number | null;
  businessTone: string;
  marketFocus: string;
  inheritMatrizSegment: boolean;
  isActive: boolean;
  demoDataGenerated: boolean;
  demoGeneratedAt: string | null;
  createdAt: string;
  updatedAt: string;
  activeUsers: number;
  pendingPins: number;
}

export interface AdminBranchUser {
  userId: string;
  email: string;
  role: string;
  isActive: boolean;
  lastLoginAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateBranchUserRequest {
  email: string;
  password: string;
  role: "BRANCH_MANAGER" | "BRANCH_STAFF";
}

export interface UpdateBranchRequest {
  name?: string;
  slug?: string;
  title?: string;
  description?: string;
  pickupAddress?: string;
  pickupNeighborhood?: string;
  pickupCity?: string;
  pickupState?: string;
  pickupCep?: string;
  pickupNotes?: string;
  businessSegment?: string;
  businessSegmentOther?: string;
  specialties?: string;
  keyIngredients?: string;
  targetAudience?: string;
  targetTicket?: number | null;
  targetMargin?: number | null;
  businessTone?: string;
  marketFocus?: string;
  inheritMatrizSegment?: boolean;
  isActive?: boolean;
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

async function postJson<T>(path: string, body: Record<string, unknown> = {}): Promise<T> {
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

  // ============================================================
  // Branch Management
  // ============================================================

  static getBranches(): Promise<AdminBranch[]> {
    return getJson(`${this.base}/branches?${adminQuery()}`);
  }

  static getBranch(branchId: string): Promise<AdminBranch> {
    return getJson(`${this.base}/branches/${encodeURIComponent(branchId)}?${adminQuery()}`);
  }

  static async updateBranch(branchId: string, data: UpdateBranchRequest): Promise<AdminBranch> {
    const response = await fetch(apiUrl(`${this.base}/branches/${encodeURIComponent(branchId)}?${adminQuery()}`), {
      method: "PUT",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(data),
    });
    return readApiResponse<AdminBranch>(response);
  }

  static deleteBranch(branchId: string): Promise<void> {
    return this.delete(`/branches/${encodeURIComponent(branchId)}?${adminQuery()}`);
  }

  static getBranchUsers(branchId: string): Promise<AdminBranchUser[]> {
    return getJson(`${this.base}/branches/${encodeURIComponent(branchId)}/users?${adminQuery()}`);
  }

  static createBranchUser(branchId: string, data: CreateBranchUserRequest): Promise<{ userId: string; message: string }> {
    return postJson(`${this.base}/branches/${encodeURIComponent(branchId)}/users?${adminQuery()}`, data as unknown as Record<string, unknown>);
  }

  static deactivateBranchUser(branchId: string, userId: string): Promise<void> {
    return this.delete(`/branches/${encodeURIComponent(branchId)}/users/${encodeURIComponent(userId)}?${adminQuery()}`);
  }

  static requestPasswordResetForUser(branchId: string, userId: string): Promise<{ resetToken: string; expiresAt: string; message: string }> {
    return postJson(`${this.base}/branches/${encodeURIComponent(branchId)}/users/${encodeURIComponent(userId)}/reset-password?${adminQuery()}`, {});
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
