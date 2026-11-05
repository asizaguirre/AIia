/**
 * ServerConfigStore.ts — Persistência da URL do backend para APK Android.
 *
 * Prioridade de resolução do API_ROOT:
 *  1. URL salva em @capacitor/preferences (configurada pelo usuário na APK)
 *  2. VITE_BACK_NODE_URL do .env (URL padrão definida no build)
 *  3. Vazio → mesma origem (web only)
 *
 * Os plugins Capacitor são acessados via `window.Capacitor.Plugins` para
 * evitar imports estáticos — o frontend não tem esses pacotes instalados.
 * Em web usa localStorage como fallback transparente.
 */

const PREF_KEY      = "alex_backend_url";
const FIRST_RUN_KEY = "alex_first_run_done";

function isCapacitor(): boolean {
  return (
    typeof window !== "undefined" &&
    !!(window as unknown as Record<string, unknown>)["Capacitor"]
  );
}

// Acessa @capacitor/preferences via global injetado pela WebView nativa
function getPrefsPlugin(): { get(o:{key:string}): Promise<{value:string|null}>; set(o:{key:string;value:string}): Promise<void>; remove(o:{key:string}): Promise<void> } | null {
  try {
    const cap = (window as unknown as { Capacitor?: { Plugins?: Record<string, unknown> } }).Capacitor;
    const plugin = cap?.Plugins?.["Preferences"] ?? cap?.Plugins?.["Storage"];
    return plugin as ReturnType<typeof getPrefsPlugin> ?? null;
  } catch {
    return null;
  }
}

async function prefGet(key: string): Promise<string | null> {
  const plugin = isCapacitor() ? getPrefsPlugin() : null;
  if (plugin) {
    try {
      const result = await plugin.get({ key });
      return result.value;
    } catch { /* fall through */ }
  }
  return localStorage.getItem(key);
}

async function prefSet(key: string, value: string): Promise<void> {
  const plugin = isCapacitor() ? getPrefsPlugin() : null;
  if (plugin) {
    try {
      await plugin.set({ key, value });
      return;
    } catch { /* fall through */ }
  }
  localStorage.setItem(key, value);
}

async function prefRemove(key: string): Promise<void> {
  const plugin = isCapacitor() ? getPrefsPlugin() : null;
  if (plugin) {
    try {
      await plugin.remove({ key });
      return;
    } catch { /* fall through */ }
  }
  localStorage.removeItem(key);
}

export class ServerConfigStore {
  /**
   * Retorna a URL base do backend (sem barra final).
    * Em web no Vite usa a origem atual; no app nativo usa Preferences e o env.
   */
  static async get(): Promise<string> {
     if (
       !isCapacitor() &&
       import.meta.env.DEV &&
       typeof window !== "undefined" &&
       ["http:", "https:"].includes(window.location.protocol)
     ) {
       return window.location.origin;
     }

     const saved = await prefGet(PREF_KEY);
    if (saved) return saved.replace(/\/+$/, "");
    const envUrl = (import.meta.env.VITE_BACK_NODE_URL ?? "").trim();
    return envUrl.replace(/\/+$/, "");
  }

  /** Persiste a URL do backend escolhida pelo usuário. */
  static async set(url: string): Promise<void> {
    const normalized = url.trim().replace(/\/+$/, "");
    await prefSet(PREF_KEY, normalized);
    await prefSet(FIRST_RUN_KEY, "done");
  }

  /** Remove a URL configurada (volta ao valor de build). */
  static async clear(): Promise<void> {
    await prefRemove(PREF_KEY);
  }

  /**
   * Retorna true se o app nunca foi configurado com uma URL manual.
   * Só relevante na APK; em web sempre retorna false.
   */
  static async isFirstRun(): Promise<boolean> {
    if (!isCapacitor()) return false;
    const done = await prefGet(FIRST_RUN_KEY);
    if (done) return false;
    const url = await prefGet(PREF_KEY);
    return !url;
  }

  /**
   * Testa a conectividade com o backend (GET /api/auth/config).
   * Retorna o nome do nó ou lança erro.
   */
  static async testConnection(url: string): Promise<string> {
    const base = url.trim().replace(/\/+$/, "");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${base}/api/auth/config`, {
        signal: controller.signal,
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json() as Record<string, unknown>;
      const name =
        typeof json.appName === "string" ? json.appName :
        typeof json.nodeName === "string" ? json.nodeName :
        "AlEx Grid Back-Node";
      return name;
    } finally {
      clearTimeout(timeout);
    }
  }
}
