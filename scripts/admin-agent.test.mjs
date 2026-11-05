import assert from "node:assert/strict";
import { once } from "node:events";
import test from "node:test";
import { actionSpec, createAdminAgentServer, isLocalOrigin } from "./admin-agent.mjs";

test("deploy actions use only fixed script arguments", () => {
  const start = actionSpec("start", undefined, false);
  assert.equal(start.command, "bash");
  assert.deepEqual(start.args.slice(1), ["start"]);

  const install = actionSpec("install", "back-node", true);
  assert.deepEqual(install.args.slice(1), ["install", "back-node"]);
  const agentStatus = actionSpec("admin-agent", "status", false);
  assert.deepEqual(agentStatus.args.slice(1), ["admin-agent", "status"]);
  assert.throws(() => actionSpec("install", "unknown", true), /não permitido/);
  assert.throws(() => actionSpec("run", "rm -rf /", true), /não permitido/);
  assert.throws(() => actionSpec("admin-agent", "unknown", true), /não permitido/);
});

test("mutating and public actions require explicit confirmation", () => {
  for (const [action, target] of [
    ["stop"],
    ["install", "all"],
    ["rebuild", "frontend"],
    ["tunnel"],
    ["prepare"],
    ["prepare-install"],
    ["images", "all"],
    ["host"],
    ["admin-agent", "stop"],
  ]) {
    assert.throws(() => actionSpec(action, target, false), /confirmação explícita/);
    assert.equal(actionSpec(action, target, true).confirmationRequired, true);
  }
  assert.equal(actionSpec("admin-agent", "start", false).confirmationRequired, false);
  assert.equal(actionSpec("admin-agent", "status", false).confirmationRequired, false);
});

test("browser origins are restricted to local app origins", () => {
  assert.equal(isLocalOrigin("http://127.0.0.1:8080"), true);
  assert.equal(isLocalOrigin("http://localhost:5173"), true);
  assert.equal(isLocalOrigin("https://example.com"), false);
  assert.equal(isLocalOrigin("http://192.168.0.101:8080"), false);
});

test("agent health and CORS reject non-local origins", async (t) => {
  const server = createAdminAgentServer({
    authenticate: async () => ({ ok: false, status: 401, message: "Sessão administrativa ausente." }),
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  }));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const base = `http://127.0.0.1:${address.port}`;

  const health = await fetch(`${base}/health`);
  assert.equal(health.status, 200);
  assert.deepEqual(await health.json(), { status: "UP" });

  const denied = await fetch(`${base}/api/jobs`, {
    method: "POST",
    headers: {
      Origin: "http://127.0.0.1:8080",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action: "start" }),
  });
  assert.equal(denied.status, 401);

  const remoteOrigin = await fetch(`${base}/api/jobs`, {
    method: "POST",
    headers: {
      Origin: "https://example.com",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ action: "start" }),
  });
  assert.equal(remoteOrigin.status, 403);
});
