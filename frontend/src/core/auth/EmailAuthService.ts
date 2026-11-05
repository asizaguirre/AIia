/**
 * EmailAuthService.ts — Frontend service for email/password authentication with branch-scoped JWT.
 * Handles login, registration, token refresh, and password reset.
 */

import { apiUrl } from "../net/ApiClient";
import { readApiResponse } from "../net/ApiClient";

export interface BranchUser {
  userId: string;
  email: string;
  branchId: string;
  branchName: string;
  branchSlug: string;
  tenantId: string;
  tenantName: string;
  role: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface EmailAuthResult {
  success: boolean;
  message: string;
  user?: BranchUser;
  tokens?: AuthTokens;
}

export interface RegisterBranchUserRequest {
  tenantId: string;
  branchId: string;
  email: string;
  password: string;
  role?: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface RefreshTokenRequest {
  refreshToken: string;
}

export interface ForgotPasswordRequest {
  email: string;
}

export interface ResetPasswordRequest {
  resetToken: string;
  newPassword: string;
}

const ACCESS_TOKEN_KEY = "alex_branch_access_token";
const REFRESH_TOKEN_KEY = "alex_branch_refresh_token";
const BRANCH_USER_KEY = "alex_branch_user";

/**
 * Service for email/password authentication with branch-scoped access.
 */
export class EmailAuthService {
  private static instance: EmailAuthService;
  private accessToken: string | null = null;
  private refreshToken: string | null = null;
  private branchUser: BranchUser | null = null;

  private constructor() {
    // Load tokens from localStorage on initialization
    this.loadFromStorage();
  }

  public static getInstance(): EmailAuthService {
    if (!EmailAuthService.instance) {
      EmailAuthService.instance = new EmailAuthService();
    }
    return EmailAuthService.instance;
  }

  /**
   * Load tokens and user from localStorage.
   */
  private loadFromStorage(): void {
    try {
      this.accessToken = localStorage.getItem(ACCESS_TOKEN_KEY);
      this.refreshToken = localStorage.getItem(REFRESH_TOKEN_KEY);
      const userJson = localStorage.getItem(BRANCH_USER_KEY);
      if (userJson) {
        this.branchUser = JSON.parse(userJson);
      }
    } catch (e) {
      console.warn("Failed to load auth from storage:", e);
      this.clearStorage();
    }
  }

  /**
   * Save tokens and user to localStorage.
   */
  private saveToStorage(tokens: AuthTokens, user: BranchUser): void {
    this.accessToken = tokens.accessToken;
    this.refreshToken = tokens.refreshToken;
    this.branchUser = user;

    localStorage.setItem(ACCESS_TOKEN_KEY, tokens.accessToken);
    localStorage.setItem(REFRESH_TOKEN_KEY, tokens.refreshToken);
    localStorage.setItem(BRANCH_USER_KEY, JSON.stringify(user));
  }

  /**
   * Clear all auth data from storage.
   */
  private clearStorage(): void {
    this.accessToken = null;
    this.refreshToken = null;
    this.branchUser = null;

    localStorage.removeItem(ACCESS_TOKEN_KEY);
    localStorage.removeItem(REFRESH_TOKEN_KEY);
    localStorage.removeItem(BRANCH_USER_KEY);
  }

  /**
   * Get current access token.
   */
  public getAccessToken(): string | null {
    return this.accessToken;
  }

  /**
   * Get current refresh token.
   */
  public getRefreshToken(): string | null {
    return this.refreshToken;
  }

  /**
   * Get current branch user.
   */
  public getBranchUser(): BranchUser | null {
    return this.branchUser;
  }

  /**
   * Check if user is authenticated.
   */
  public isAuthenticated(): boolean {
    return !!this.accessToken && !!this.branchUser;
  }

  /**
   * Set a direct session (e.g. from Matriz delegation or branch switch).
   */
  public setDirectSession(user: BranchUser, token?: string): void {
    const accessToken = token || `branch_session_${user.branchId}_${Date.now()}`;
    const refreshToken = `branch_refresh_${user.branchId}_${Date.now()}`;
    this.saveToStorage({ accessToken, refreshToken }, user);
  }

  /**
   * Register a new branch user.
   */
  public async register(request: RegisterBranchUserRequest): Promise<EmailAuthResult> {
    try {
      const response = await fetch(apiUrl("/api/auth/email/register"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
        userId: string;
        email: string;
        branchId: string;
        tenantId: string;
      }>(response);

      if (!result.success) {
        return {
          success: false,
          message: result.message,
        };
      }

      return {
        success: true,
        message: result.message,
        user: {
          userId: result.userId,
          email: result.email,
          branchId: result.branchId,
          branchName: "",
          branchSlug: "",
          tenantId: result.tenantId,
          tenantName: "",
          role: request.role || "BRANCH_MANAGER",
        },
      };
    } catch (error) {
      console.error("Registration failed:", error);
      return {
        success: false,
        message: "Erro ao registrar usuário. Tente novamente.",
      };
    }
  }

  /**
   * Login with email and password.
   */
  public async login(request: LoginRequest): Promise<EmailAuthResult> {
    try {
      const response = await fetch(apiUrl("/api/auth/email/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
        accessToken: string;
        refreshToken: string;
        user: BranchUser;
      }>(response);

      if (!result.success) {
        return {
          success: false,
          message: result.message,
        };
      }

      // Save tokens and user
      this.saveToStorage(
        { accessToken: result.accessToken, refreshToken: result.refreshToken },
        result.user
      );

      return {
        success: true,
        message: result.message,
        user: result.user,
        tokens: { accessToken: result.accessToken, refreshToken: result.refreshToken },
      };
    } catch (error) {
      console.error("Login failed:", error);
      return {
        success: false,
        message: "Erro ao fazer login. Verifique suas credenciais.",
      };
    }
  }

  /**
   * Branch-specific login (same as login but explicit branch context).
   */
  public async branchLogin(request: LoginRequest): Promise<EmailAuthResult> {
    try {
      const response = await fetch(apiUrl("/api/branch/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
        accessToken: string;
        refreshToken: string;
        user: BranchUser;
      }>(response);

      if (!result.success) {
        return {
          success: false,
          message: result.message,
        };
      }

      this.saveToStorage(
        { accessToken: result.accessToken, refreshToken: result.refreshToken },
        result.user
      );

      return {
        success: true,
        message: result.message,
        user: result.user,
        tokens: { accessToken: result.accessToken, refreshToken: result.refreshToken },
      };
    } catch (error) {
      console.error("Branch login failed:", error);
      return {
        success: false,
        message: "Erro ao fazer login na filial. Verifique suas credenciais.",
      };
    }
  }

  /**
   * Refresh access token using refresh token.
   */
  public async refreshAccessToken(): Promise<EmailAuthResult> {
    if (!this.refreshToken) {
      return { success: false, message: "Nenhum token de refresh disponível" };
    }

    try {
      const response = await fetch(apiUrl("/api/auth/email/refresh"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: this.refreshToken }),
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
        accessToken: string;
        refreshToken: string;
        user: BranchUser;
      }>(response);

      if (!result.success) {
        // Refresh failed, clear auth
        this.logout();
        return {
          success: false,
          message: result.message,
        };
      }

      // Update tokens
      this.saveToStorage(
        { accessToken: result.accessToken, refreshToken: result.refreshToken },
        result.user
      );

      return {
        success: true,
        message: result.message,
        user: result.user,
        tokens: { accessToken: result.accessToken, refreshToken: result.refreshToken },
      };
    } catch (error) {
      console.error("Token refresh failed:", error);
      this.logout();
      return {
        success: false,
        message: "Sessão expirada. Faça login novamente.",
      };
    }
  }

  /**
   * Get authenticated user profile.
   */
  public async getProfile(): Promise<EmailAuthResult> {
    if (!this.accessToken) {
      return { success: false, message: "Não autenticado" };
    }

    try {
      const response = await fetch(apiUrl("/api/branch/profile"), {
        method: "GET",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.accessToken}`,
        },
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
        user: BranchUser;
      }>(response);

      if (!result.success) {
        return {
          success: false,
          message: result.message,
        };
      }

      // Update cached user
      this.branchUser = result.user;
      localStorage.setItem(BRANCH_USER_KEY, JSON.stringify(result.user));

      return { success: true, message: "Perfil obtido com sucesso", user: result.user };
    } catch (error) {
      console.error("Get profile failed:", error);
      return {
        success: false,
        message: "Erro ao obter perfil",
      };
    }
  }

  /**
   * Request password reset.
   */
  public async forgotPassword(request: ForgotPasswordRequest): Promise<EmailAuthResult> {
    try {
      const response = await fetch(apiUrl("/api/auth/email/forgot-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
      }>(response);

      return {
        success: result.success,
        message: result.message,
      };
    } catch (error) {
      console.error("Forgot password failed:", error);
      return {
        success: false,
        message: "Erro ao solicitar reset de senha",
      };
    }
  }

  /**
   * Reset password with token.
   */
  public async resetPassword(request: ResetPasswordRequest): Promise<EmailAuthResult> {
    try {
      const response = await fetch(apiUrl("/api/auth/email/reset-password"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(request),
      });

      const result = await readApiResponse<{
        success: boolean;
        message: string;
      }>(response);

      return {
        success: result.success,
        message: result.message,
      };
    } catch (error) {
      console.error("Reset password failed:", error);
      return {
        success: false,
        message: "Erro ao redefinir senha",
      };
    }
  }

  /**
   * Logout user.
   */
  public logout(): void {
    this.clearStorage();
  }

  /**
   * Get authorization header for API requests.
   */
  public getAuthHeader(): Record<string, string> | null {
    if (!this.accessToken) return null;
    return { Authorization: `Bearer ${this.accessToken}` };
  }
}

/**
 * Hook for using email auth in React components.
 */
export function useEmailAuth() {
  const auth = EmailAuthService.getInstance();
  return auth;
}