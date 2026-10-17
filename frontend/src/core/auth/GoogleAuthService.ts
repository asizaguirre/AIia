/**
 * Verifies Google Identity Services credentials with the Back-Node and keeps
 * only the short-lived, server-issued application session in sessionStorage.
 */
export interface GoogleUserSession {
  email: string;
  name: string;
  picture?: string;
  isAdmin?: boolean;
  googleToken: string;
}

export interface BusinessRegistrationRequest {
  name: string;
  segment: string;
  tier: "standard" | "pro" | "enterprise";
  pin: string;
}

const API_ROOT = (import.meta.env.VITE_BACK_NODE_URL || "").replace(/\/+$/, "");

export class GoogleAuthService {
  private static currentUser: GoogleUserSession | null = null;

  public static setCurrentUser(user: GoogleUserSession): void {
    this.currentUser = user;
    sessionStorage.setItem("alex_user_email", user.email);
    sessionStorage.setItem("alex_user_name", user.name);
    sessionStorage.setItem("alex_access_token", user.googleToken);
    sessionStorage.setItem("alex_is_admin", String(user.isAdmin === true));
  }

  public static getCurrentUser(): GoogleUserSession | null {
    const email = sessionStorage.getItem("alex_user_email");
    const token = sessionStorage.getItem("alex_access_token");
    if (!email || !token) return null;
    if (!this.currentUser || this.currentUser.email !== email) {
      this.currentUser = {
        email,
        name: sessionStorage.getItem("alex_user_name") || email,
        isAdmin: sessionStorage.getItem("alex_is_admin") === "true",
        googleToken: token,
      };
    }
    return this.currentUser;
  }

  public static async authenticateGoogleCredential(credential: string): Promise<GoogleUserSession> {
    const response = await fetch(`${API_ROOT}/api/access/verify`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ credential }),
    });
    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.message || "Não foi possível autenticar com o Google.");
    }
    if (result.identityVerified !== true || typeof result.token !== "string") {
      throw new Error("A identidade Google não foi verificada pelo Back-Node.");
    }

    const user: GoogleUserSession = {
      email: result.email,
      name: result.name || result.email,
      picture: result.picture,
      isAdmin: result.admin === true,
      googleToken: result.token,
    };
    this.setCurrentUser(user);
    return user;
  }

  public static clearCurrentUser(): void {
    this.currentUser = null;
    sessionStorage.removeItem("alex_user_email");
    sessionStorage.removeItem("alex_user_name");
    sessionStorage.removeItem("alex_access_token");
    sessionStorage.removeItem("alex_is_admin");
  }

  public static async registerNewBusiness(
    req: BusinessRegistrationRequest
  ): Promise<{ protocol: string; status: string; message: string }> {
    const user = this.requireUser();
    if (!/^\d{6,8}$/.test(req.pin)) {
      throw new Error("O PIN de ativação deve conter de 6 a 8 dígitos.");
    }
    const response = await fetch(`${API_ROOT}/api/business/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.googleToken}`,
      },
      body: JSON.stringify({
        ...req,
        name: req.name.trim(),
        segment: req.segment.trim(),
        owner_name: user.name,
      }),
    });
    return this.readResponse(response);
  }

  public static async checkBusinessStatus(): Promise<{
    status: "NONE" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";
    protocol?: string;
    tenant_id?: string;
    business_name?: string;
  }> {
    const user = this.requireUser();
    const response = await fetch(`${API_ROOT}/api/business/my`, {
      headers: { Authorization: `Bearer ${user.googleToken}` },
    });
    return this.readResponse(response);
  }

  public static async requestBackConf(pin: string): Promise<Record<string, unknown>> {
    const user = this.requireUser();
    const response = await fetch(`${API_ROOT}/api/business/back-conf`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${user.googleToken}`,
      },
      body: JSON.stringify({ pin }),
    });
    return this.readResponse(response);
  }

  private static requireUser(): GoogleUserSession {
    const user = this.getCurrentUser();
    if (!user) throw new Error("Autentique-se com sua conta Google antes de continuar.");
    return user;
  }

  private static async readResponse<T>(response: Response): Promise<T> {
    let result: Record<string, unknown>;
    try {
      result = await response.json();
    } catch {
      throw new Error(`A resposta do Back-Node não contém JSON válido (${response.status}).`);
    }
    if (!response.ok) {
      throw new Error(
        typeof result.message === "string" ? result.message : `A requisição falhou (${response.status}).`
      );
    }
    return result as T;
  }
}
