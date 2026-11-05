#!/usr/bin/env node

import { appendFileSync, chmodSync, mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";

const ROOT_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEPLOY_SCRIPT = path.join(ROOT_DIR, "scripts", "deploy.sh");
const AGENT_PORT = parsePort(process.env.ADMIN_AGENT_PORT, 8765);
const MAX_BODY_BYTES = 16 * 1024;
const MAX_OUTPUT_CHARS = 40_000;
const JOB_RETENTION_MS = 30 * 60 * 1000;
const jobs = new Map();
const allowedOrigins = new Set([
  "http://127.0.0.1:3000",
  "http://127.0.0.1:4173",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:8080",
  "http://localhost:3000",
  "http://localhost:4173",
  "http://localhost:5173",
  "http://localhost:8080",
]);

function parsePort(value, fallback) {
  const port = Number(value);
  return Number.isInteger(port) && port > 0 && port <= 65535 ? port : fallback;
}

function readApiPort() {
  const envFile = path.join(ROOT_DIR, "back-node", ".env");
  try {
    const line = readFileSync(envFile, "utf8")
      .split(/\r?\n/)
      .find((entry) => entry.startsWith("API_PORT="));
    return parsePort(process.env.ADMIN_AGENT_API_PORT ?? line?.slice("API_PORT=".length), 8081);
  } catch {
    return parsePort(process.env.ADMIN_AGENT_API_PORT, 8081);
  }
}

function sendJson(response, status, value, origin) {
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    ...(origin ? {
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Headers": "Authorization, Content-Type",
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Vary": "Origin",
    } : {}),
  });
  response.end(JSON.stringify(value));
}

function isLocalOrigin(origin) {
  return allowedOrigins.has(origin);
}

function actionSpec(action, target, confirmed) {
  const specs = {
    start: { args: ["start"], confirmationRequired: false },
    stop: { args: ["stop"], confirmationRequired: true },
    status: { args: ["status"], confirmationRequired: false },
    tunnel: { args: ["tunnel"], confirmationRequired: true },
    doctor: { args: ["doctor"], confirmationRequired: false },
    prepare: { args: ["prepare", "--force"], confirmationRequired: true },
    "prepare-install": { args: ["prepare-install", "--force"], confirmationRequired: true },
    host: { args: ["host"], command: "sudo", prefixArgs: ["-n"], confirmationRequired: true },
  };
  if (action === "admin-agent" && ["start", "stop", "status"].includes(target)) {
    specs["admin-agent"] = {
      args: ["admin-agent", target],
      confirmationRequired: target === "stop",
    };
  }
  if (action === "install" && ["all", "data-node", "back-node", "frontend"].includes(target)) {
    specs.install = { args: ["install", target], confirmationRequired: true };
  }
  if (action === "rebuild" && ["back-node", "frontend"].includes(target)) {
    specs.rebuild = { args: ["rebuild", target], confirmationRequired: true };
  }
  if (action === "logs" && ["back-node"].includes(target)) {
    specs.logs = { args: ["logs", target], confirmationRequired: false, longRunning: true };
  }
  if (action === "images" && ["all", "data-node", "back-node"].includes(target)) {
    specs.images = { args: ["images", target], confirmationRequired: true };
  }

  const spec = specs[action];
  if (!spec) {
    throw new Error("Ação ou alvo não permitido.");
  }
  if (spec.confirmationRequired && confirmed !== true) {
    throw new Error("Esta ação exige confirmação explícita no painel.");
  }
  return {
    command: spec.command ?? "bash",
    args: [...(spec.prefixArgs ?? []), ...(spec.command ? [DEPLOY_SCRIPT, ...spec.args] : [DEPLOY_SCRIPT, ...spec.args])],
    confirmationRequired: spec.confirmationRequired,
    longRunning: spec.longRunning === true,
    action,
    target: target ?? "",
  };
}

async function authenticateAdmin(request) {
  const authorization = request.headers.authorization;
  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
    return { ok: false, status: 401, message: "Sessão administrativa ausente." };
  }

  let response;
  try {
    response = await fetch(`http://127.0.0.1:${readApiPort()}/api/auth/session`, {
      headers: { Authorization: authorization },
      signal: AbortSignal.timeout(3000),
    });
  } catch {
    return { ok: false, status: 503, message: "A API local não está acessível para validar a sessão." };
  }
  if (!response.ok) {
    return { ok: false, status: 401, message: "Sessão inválida ou expirada." };
  }

  let session;
  try {
    session = await response.json();
  } catch {
    return { ok: false, status: 503, message: "A API local retornou uma sessão inválida." };
  }
  if (session.admin !== true || typeof session.email !== "string") {
    return { ok: false, status: 403, message: "Ação exclusiva para administradores." };
  }
  return { ok: true, email: session.email };
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      throw new Error("Corpo da requisição excede o limite.");
    }
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new Error("JSON inválido.");
  }
}

function writeAudit(record) {
  const auditDirectory = path.join(os.homedir(), ".alex-grid");
  const auditFile = path.join(auditDirectory, "admin-agent-audit.jsonl");
  mkdirSync(auditDirectory, { recursive: true, mode: 0o700 });
  chmodSync(auditDirectory, 0o700);
  appendFileSync(auditFile, `${JSON.stringify(record)}\n`, { mode: 0o600 });
  chmodSync(auditFile, 0o600);
}

function trimOutput(job, chunk) {
  job.output = `${job.output}${chunk}`.slice(-MAX_OUTPUT_CHARS);
}

function pruneJobs() {
  const cutoff = Date.now() - JOB_RETENTION_MS;
  for (const [id, job] of jobs) {
    if (job.finishedAt && job.finishedAt < cutoff) jobs.delete(id);
  }
}

function publicJob(job) {
  return {
    id: job.id,
    action: job.action,
    target: job.target,
    status: job.status,
    output: job.output,
    startedAt: job.startedAt,
    finishedAt: job.finishedAt,
    exitCode: job.exitCode,
  };
}

function startJob(spec, actor) {
  pruneJobs();
  if ([...jobs.values()].some((job) => job.status === "RUNNING")) {
    throw new Error("Já existe uma operação em execução. Aguarde ou cancele-a antes de iniciar outra.");
  }
  if (spec.action === "host" && process.getuid?.() === 0) {
    throw new Error("O executor não deve ser executado como root; configure sudo -n para a ação de alias ou faça-a manualmente.");
  }

  const id = randomUUID();
  const startedAt = new Date().toISOString();
  writeAudit({
    at: startedAt,
    actor,
    action: spec.action,
    target: spec.target,
    event: "started",
  });

  const job = {
    id,
    action: spec.action,
    target: spec.target,
    actor,
    status: "RUNNING",
    output: "",
    startedAt,
    finishedAt: null,
    exitCode: null,
    child: null,
  };
  jobs.set(id, job);

  const child = spawn(spec.command, spec.args, {
    cwd: ROOT_DIR,
    env: process.env,
    shell: false,
    stdio: ["pipe", "pipe", "pipe"],
  });
  job.child = child;
  child.stdout.on("data", (chunk) => trimOutput(job, chunk.toString()));
  child.stderr.on("data", (chunk) => trimOutput(job, chunk.toString()));
  child.on("error", (error) => trimOutput(job, `\nFalha ao iniciar operação: ${error.message}\n`));
  child.on("close", (code, signal) => {
    job.status = code === 0 ? "SUCCEEDED" : "FAILED";
    job.exitCode = code;
    job.finishedAt = new Date().toISOString();
    job.child = null;
    if (signal) trimOutput(job, `\nProcesso encerrado por ${signal}.\n`);
    try {
      writeAudit({
        at: job.finishedAt,
        actor,
        action: spec.action,
        target: spec.target,
        event: job.status.toLowerCase(),
        exitCode: code,
      });
    } catch (error) {
      trimOutput(job, `\nNão foi possível registrar o encerramento na auditoria: ${error.message}\n`);
    }
  });
  return job;
}

export function createAdminAgentServer({ authenticate = authenticateAdmin } = {}) {
  return createServer(async (request, response) => {
    const origin = request.headers.origin;
    if (origin && !isLocalOrigin(origin)) {
      sendJson(response, 403, { message: "Origem não autorizada pelo executor local." });
      return;
    }

    if (request.method === "OPTIONS") {
      if (!origin || !isLocalOrigin(origin)) {
        sendJson(response, 403, { message: "Origem não autorizada pelo executor local." });
        return;
      }
      response.writeHead(204, {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "Authorization, Content-Type",
        "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
        "Access-Control-Max-Age": "600",
        "Vary": "Origin",
      });
      response.end();
      return;
    }

    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { status: "UP" }, origin);
      return;
    }

    if (!origin || !isLocalOrigin(origin)) {
      sendJson(response, 403, { message: "A origem local é obrigatória." });
      return;
    }

    const auth = await authenticate(request);
    if (!auth.ok) {
      sendJson(response, auth.status, { message: auth.message }, origin);
      return;
    }

    try {
      if (request.method === "POST" && url.pathname === "/api/jobs") {
        const body = await readJson(request);
        const spec = actionSpec(body.action, body.target, body.confirmed);
        const job = startJob(spec, auth.email);
        sendJson(response, 202, publicJob(job), origin);
        return;
      }

      const jobMatch = url.pathname.match(/^\/api\/jobs\/([0-9a-f-]{36})(?:\/(input|cancel))?$/);
      if (jobMatch && request.method === "GET" && !jobMatch[2]) {
        const job = jobs.get(jobMatch[1]);
        if (!job) {
          sendJson(response, 404, { message: "Operação não encontrada ou expirada." }, origin);
          return;
        }
        sendJson(response, 200, publicJob(job), origin);
        return;
      }
      if (jobMatch && request.method === "POST" && jobMatch[2] === "input") {
        const job = jobs.get(jobMatch[1]);
        if (!job || job.status !== "RUNNING" || !job.child) {
          sendJson(response, 409, { message: "A operação não está aguardando entrada." }, origin);
          return;
        }
        const body = await readJson(request);
        if (typeof body.line !== "string" || body.line.length > 4096) {
          sendJson(response, 400, { message: "Entrada inválida." }, origin);
          return;
        }
        job.child.stdin.write(`${body.line}\n`);
        sendJson(response, 202, { accepted: true }, origin);
        return;
      }
      if (jobMatch && request.method === "POST" && jobMatch[2] === "cancel") {
        const job = jobs.get(jobMatch[1]);
        if (!job || job.status !== "RUNNING" || !job.child) {
          sendJson(response, 409, { message: "A operação não está em execução." }, origin);
          return;
        }
        job.child.kill("SIGTERM");
        sendJson(response, 202, { accepted: true }, origin);
        return;
      }
      sendJson(response, 404, { message: "Rota não encontrada." }, origin);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Falha na requisição.";
      sendJson(response, 400, { message }, origin);
    }
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = createAdminAgentServer();
  server.listen(AGENT_PORT, "127.0.0.1", () => {
    console.log(`Executor administrativo local ativo em http://127.0.0.1:${AGENT_PORT}`);
  });
}

export { actionSpec, isLocalOrigin };
