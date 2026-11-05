import { beforeEach, describe, expect, it } from "vitest";
import { ServerConfigStore } from "../../config/ServerConfigStore";
import { API_ROOT, apiUrl, tenantApiUrl } from "../ApiClient";

describe("web development API routing", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("uses relative API paths so Vite can proxy requests from local and tunneled browsers", () => {
    expect(API_ROOT).toBe("");
    expect(apiUrl("/api/health")).toBe("/api/health");
    expect(tenantApiUrl("https://tenant.example", "/api/health")).toBe("/api/health");
  });

  it("uses the current browser origin instead of a stale saved backend URL", async () => {
    localStorage.setItem("alex_backend_url", "https://expired.ngrok-free.app");

    await expect(ServerConfigStore.get()).resolves.toBe(window.location.origin);
  });
});
