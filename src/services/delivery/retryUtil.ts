// src/services/delivery/retryUtil.ts

/** Simple exponential back‑off retry helper */
export async function retry<T>(
  fn: () => Promise<T>,
  attempts = 3,
  delayMs = 200,
  factor = 2
): Promise<T> {
  let attempt = 0;
  let lastError: any;
  while (attempt < attempts) {
    try {
      return await fn();
    } catch (e) {
      lastError = e;
      attempt++;
      if (attempt < attempts) {
        await new Promise((res) => setTimeout(res, delayMs * Math.pow(factor, attempt - 1)));
      }
    }
  }
  throw lastError;
}
