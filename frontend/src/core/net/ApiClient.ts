const configuredApiRoot = (import.meta.env.VITE_BACK_NODE_URL || "").trim();

export const API_ROOT = configuredApiRoot.replace(/\/+$/, "");

export function apiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  return `${API_ROOT}${normalizedPath}`;
}

export async function readApiResponse<T>(response: Response): Promise<T> {
  let result: unknown;
  try {
    result = await response.json();
  } catch {
    throw new Error(`A API retornou uma resposta inválida (${response.status}).`);
  }

  if (!response.ok) {
    const message =
      typeof result === "object" && result !== null && "message" in result
        ? (result as { message?: unknown }).message
        : undefined;
    throw new Error(
      typeof message === "string" ? message : `A requisição falhou (${response.status}).`
    );
  }
  return result as T;
}
