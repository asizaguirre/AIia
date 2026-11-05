const useViteProxy =
  import.meta.env.DEV &&
  typeof window !== "undefined" &&
  ["http:", "https:"].includes(window.location.protocol) &&
  !("Capacitor" in window);
const configuredApiRoot = useViteProxy
  ? ""
  : (import.meta.env.VITE_BACK_NODE_URL || "").trim();

export const API_ROOT = configuredApiRoot.replace(/\/+$/, "");

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_ROOT}${normalizedPath}`;
}

export function tenantApiUrl(primaryEndpoint: string, path: string): string {
  const endpoint = new URL(primaryEndpoint);
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  const endpointPath = `${endpoint.pathname.replace(/\/+$/, "")}${normalizedPath}`;

  if (API_ROOT) return `${API_ROOT}${endpointPath}`;
  if (typeof window !== "undefined" && ["http:", "https:"].includes(window.location.protocol)) {
    return endpointPath;
  }
  return `${endpoint.origin}${endpointPath}`;
}

export async function readApiResponse<T>(response: Response): Promise<T> {
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(`A API retornou uma resposta inválida (${response.status}).`);
  }

  if (!response.ok) {
    const body = typeof result === "object" && result !== null
      ? result as Record<string, unknown>
      : {};
    const message = [body.message, body.detail, body.title, body.error]
      .find((value): value is string => typeof value === "string" && value.trim().length > 0);
    throw new Error(
      message ?? `A requisição falhou (${response.status}).`
    );
  }
  return result as T;
}
