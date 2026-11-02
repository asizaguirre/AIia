/**
 * AdminPortalService.ts — Frontend service for Admin Portal API calls.
 * Provides typed access to all /api/admin/portal/** endpoints.
 */

import { apiUrl, readApiResponse } from "../net/ApiClient";
import { GoogleAuthService } from "../auth/GoogleAuthService";

// ========== Types matching backend DTOs ==========

export interface ServiceStatus {
  id: string;
  name: string;
  node: string;
  status: string;
  health: string;
  ports: string;
  image?: string;
  createdAt?: number;
  labels: Record<string, string>;
}

export interface NodeStatus {
  nodeId: string;
  nodeName: string;
  directory: string;
  installed: boolean;
  services: ServiceStatus[];
  error: string | null;
}

export interface SystemHealth {
  overallStatus: string;
  timestamp: string;
  nodes: NodeStatus[];
  summary: Record<string, unknown>;
}

export interface ActionResult {
  success: boolean;
  message: string;
  output: string;
}

export interface PortEntry {
  key: string;
  serviceName: string;
  node: string;
  port: number;
  bindIp: string;
  publicExposed: boolean;
  inUse: boolean;
  conflictDetails: string;
}

export interface PortConflict {
  port: string;
  service: string;
  node: string;
  details: string;
  process: string;
}

export interface PortCheckResult {
  ports: PortEntry[];
  conflicts: PortConflict[];
  allClear: boolean;
}

export interface ReconfigureResult {
  success: boolean;
  message: string;
  previousValue: string;
  newValue: string;
}

export interface DeploymentStatus {
  nodeId: string;
  installed: boolean;
  version: string;
  topology: string;
  services: string[];
  endpoints: Record<string, string>;
  lastDeployedAt: string;
}

export interface InstallRequest {
  topology: "distributed";
  envOverrides?: Record<string, Record<string, string>>;
  autoStart: boolean;
}

export interface InstallResult {
  success: boolean;
  deploymentId: string;
  message: string;
  statuses: DeploymentStatus[];
}

export interface DeploymentJob {
  id: string;
  type: string;
  target: string;
  status: string;
  message: string;
  progress: number;
  startedAt: string;
  completedAt: string | null;
  metadata: Record<string, unknown>;
}

export interface ConfigEntry {
  key: string;
  value: string;
  description: string;
  sensitive: boolean;
  node: string;
}

export interface ConfigUpdateResult {
  success: boolean;
  message: string;
  updated: Record<string, string>;
}

export interface BackupJob {
  id: string;
  status: string;
  message: string;
  volumes: string[];
  timestamp: string;
}

export interface BackupResult {
  success: boolean;
  backupId: string;
  message: string;
  volumes: string[];
}

export interface UpdateResult {
  success: boolean;
  message: string;
  updatedImages: string[];
}

export interface SystemMetrics {
  timestamp: string;
  overallStatus: string;
  summary: Record<string, unknown>;
  nodes: Array<{
    nodeId: string;
    nodeName: string;
    installed: boolean;
    serviceCount: number;
    runningCount: number;
    healthyCount: number;
    error: string | null;
  }>;
}

// ========== Helper ==========

function authHeaders(): Record<string, string> {
  const user = GoogleAuthService.getCurrentUser();
  if (!user?.googleToken) throw new Error("Not authenticated");
  return { Authorization: `Bearer ${user.googleToken}` };
}

// ========== Service Class ==========

export class AdminPortalService {
  private static base = "/api/admin/portal";

  // ---- Health & Status ----
  static async getSystemHealth(): Promise<SystemHealth> {
    const res = await fetch(apiUrl(`${this.base}/health`), { headers: authHeaders() });
    return readApiResponse<SystemHealth>(res);
  }

  static async getAllServices(): Promise<NodeStatus[]> {
    const res = await fetch(apiUrl(`${this.base}/services`), { headers: authHeaders() });
    return readApiResponse<NodeStatus[]>(res);
  }

  static async getNodeServices(nodeId: string): Promise<NodeStatus | null> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}`), { headers: authHeaders() });
    if (res.status === 404) return null;
    return readApiResponse<NodeStatus>(res);
  }

  // ---- Service Control ----
  static async startService(nodeId: string, serviceName: string): Promise<ActionResult> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/${serviceName}/start`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<ActionResult>(res);
  }

  static async stopService(nodeId: string, serviceName: string): Promise<ActionResult> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/${serviceName}/stop`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<ActionResult>(res);
  }

  static async restartService(nodeId: string, serviceName: string): Promise<ActionResult> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/${serviceName}/restart`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<ActionResult>(res);
  }

  static async rebuildService(nodeId: string, serviceName: string): Promise<ActionResult> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/${serviceName}/rebuild`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<ActionResult>(res);
  }

  static async startAllServices(nodeId: string): Promise<ActionResult> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/start-all`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<ActionResult>(res);
  }

  static async stopAllServices(nodeId: string): Promise<ActionResult> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/stop-all`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<ActionResult>(res);
  }

  static async getServiceLogs(nodeId: string, serviceName: string, tail = 100): Promise<string[]> {
    const res = await fetch(apiUrl(`${this.base}/services/${nodeId}/${serviceName}/logs?tail=${tail}`), {
      headers: authHeaders(),
    });
    return readApiResponse<string[]>(res);
  }

  // ---- Port Management ----
  static async getPortRegistry(): Promise<PortCheckResult> {
    const res = await fetch(apiUrl(`${this.base}/ports`), { headers: authHeaders() });
    return readApiResponse<PortCheckResult>(res);
  }

  static async checkPortConflicts(): Promise<PortCheckResult> {
    const res = await fetch(apiUrl(`${this.base}/ports/check`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<PortCheckResult>(res);
  }

  static async reconfigurePort(nodeId: string, portKey: string, port: number, bindIp?: string): Promise<ReconfigureResult> {
    const res = await fetch(apiUrl(`${this.base}/ports/${nodeId}/${portKey}`), {
      method: "PUT",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify({ port, bindIp }),
    });
    return readApiResponse<ReconfigureResult>(res);
  }

  static async suggestFreePorts(nodeId: string): Promise<Record<string, number>> {
    const res = await fetch(apiUrl(`${this.base}/ports/suggest/${nodeId}`), { headers: authHeaders() });
    return readApiResponse<Record<string, number>>(res);
  }

  // ---- Deployment ----
  static async getDeploymentStatus(): Promise<DeploymentStatus[]> {
    const res = await fetch(apiUrl(`${this.base}/deploy/status`), { headers: authHeaders() });
    return readApiResponse<DeploymentStatus[]>(res);
  }

  static async installSystem(request: InstallRequest): Promise<InstallResult> {
    const res = await fetch(apiUrl(`${this.base}/deploy/install`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(request),
    });
    return readApiResponse<InstallResult>(res);
  }

  static async getDeploymentJob(jobId: string): Promise<DeploymentJob | null> {
    const res = await fetch(apiUrl(`${this.base}/deploy/jobs/${jobId}`), { headers: authHeaders() });
    if (res.status === 404) return null;
    return readApiResponse<DeploymentJob>(res);
  }

  static async getRecentJobs(limit = 20): Promise<DeploymentJob[]> {
    const res = await fetch(apiUrl(`${this.base}/deploy/jobs?limit=${limit}`), { headers: authHeaders() });
    return readApiResponse<DeploymentJob[]>(res);
  }

  // ---- Configuration ----
  static async getAllConfigurations(): Promise<Record<string, ConfigEntry[]>> {
    const res = await fetch(apiUrl(`${this.base}/config`), { headers: authHeaders() });
    return readApiResponse<Record<string, ConfigEntry[]>>(res);
  }

  static async updateConfiguration(nodeId: string, updates: Record<string, string>): Promise<ConfigUpdateResult> {
    const res = await fetch(apiUrl(`${this.base}/config/${nodeId}`), {
      method: "PUT",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
      body: JSON.stringify(updates),
    });
    return readApiResponse<ConfigUpdateResult>(res);
  }

  // ---- Backup/Restore ----
  static async createBackup(): Promise<BackupJob> {
    const res = await fetch(apiUrl(`${this.base}/backup`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<BackupJob>(res);
  }

  static async restoreBackup(backupId: string): Promise<BackupJob> {
    const res = await fetch(apiUrl(`${this.base}/restore/${backupId}`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<BackupJob>(res);
  }

  static async listBackups(): Promise<BackupResult[]> {
    const res = await fetch(apiUrl(`${this.base}/backups`), { headers: authHeaders() });
    return readApiResponse<BackupResult[]>(res);
  }

  // ---- Updates ----
  static async updateSystem(): Promise<UpdateResult> {
    const res = await fetch(apiUrl(`${this.base}/update`), {
      method: "POST",
      headers: { ...authHeaders(), "Content-Type": "application/json" },
    });
    return readApiResponse<UpdateResult>(res);
  }

  // ---- Metrics ----
  static async getSystemMetrics(): Promise<SystemMetrics> {
    const res = await fetch(apiUrl(`${this.base}/metrics`), { headers: authHeaders() });
    return readApiResponse<SystemMetrics>(res);
  }
}