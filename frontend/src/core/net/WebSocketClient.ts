/**
 * WebSocketClient.ts — Cliente WebSocket Seguro em Tempo Real para AlEx Grid
 * 
 * Funcionalidades:
 * 1. Conexão bidirecional com o back-node para recebimento de pedidos de entrega em tempo real.
 * 2. Autenticação via Query Token criptografado / Ticket temporário.
 * 3. Reconexão automática com backoff exponencial.
 * 4. Ping/Pong Heartbeat para detecção de quedas de rede.
 * 5. Despacho de eventos tipados para a camada de visualização (Kanban de pedidos, agentes).
 */

import { BackConfManager } from "../crypto/BackConfManager";
import { DeliveryOrder } from "../../modules/delivery/DeliveryPlatformManager";

export type MessageHandler = (order: DeliveryOrder) => void;

export class WebSocketClient {
  private static ws: WebSocket | null = null;
  private static handlers: Set<MessageHandler> = new Set();
  private static reconnectAttempts = 0;
  private static maxReconnectAttempts = 10;
  private static reconnectIntervalMs = 2000;
  private static pingIntervalId: any = null;

  public static connect(): void {
    const session = BackConfManager.getActiveSession();
    if (!session) {
      console.warn("[WebSocketClient] Sem sessão ativa de back-conf. Conexão abortada.");
      return;
    }

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    try {
      const url = new URL(session.websocketEndpoint || "ws://localhost:8080/ws/orders");
      const useViteProxy =
        import.meta.env.DEV &&
        typeof window !== "undefined" &&
        ["http:", "https:"].includes(window.location.protocol) &&
        !("Capacitor" in window);
      if (useViteProxy) {
        url.protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
        url.host = window.location.host;
      }
      url.searchParams.set("tenant_id", session.tenantId);
      url.searchParams.set("token", session.tenantToken);

      this.ws = new WebSocket(url.toString());

      this.ws.onopen = () => {
        console.log("[WebSocketClient] Conectado em tempo real ao Back-Node:", url.host);
        this.reconnectAttempts = 0;
        this.startHeartbeat();
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (data.type === "NEW_ORDER" || data.type === "ORDER_UPDATE") {
            const order: DeliveryOrder = data.order;
            this.notifyHandlers(order);
          }
        } catch (e) {
          console.error("[WebSocketClient] Erro ao decodificar mensagem do socket:", e);
        }
      };

      this.ws.onclose = (event) => {
        console.warn("[WebSocketClient] Conexão encerrada pelo servidor (Code:", event.code, "). Tentando reconectar...");
        this.stopHeartbeat();
        this.scheduleReconnect();
      };

      this.ws.onerror = (error) => {
        console.error("[WebSocketClient] Erro na conexão do WebSocket:", error);
      };
    } catch (err) {
      console.error("[WebSocketClient] Falha ao iniciar WebSocket:", err);
      this.scheduleReconnect();
    }
  }

  public static subscribe(handler: MessageHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  private static notifyHandlers(order: DeliveryOrder): void {
    this.handlers.forEach((h) => {
      try {
        h(order);
      } catch (e) {
        console.error("[WebSocketClient] Erro no handler:", e);
      }
    });
  }

  private static scheduleReconnect(): void {
    if (this.reconnectAttempts >= this.maxReconnectAttempts) {
      console.warn("[WebSocketClient] Limite de tentativas de reconexão atingido.");
      return;
    }

    const backoff = Math.min(30000, this.reconnectIntervalMs * Math.pow(1.5, this.reconnectAttempts));
    this.reconnectAttempts++;

    setTimeout(() => {
      console.log(`[WebSocketClient] Tentando reconectar (${this.reconnectAttempts}/${this.maxReconnectAttempts})...`);
      this.connect();
    }, backoff);
  }

  private static startHeartbeat(): void {
    this.stopHeartbeat();
    this.pingIntervalId = setInterval(() => {
      if (this.ws && this.ws.readyState === WebSocket.OPEN) {
        this.ws.send(JSON.stringify({ type: "PING", timestamp: Date.now() }));
      }
    }, 25000);
  }

  private static stopHeartbeat(): void {
    if (this.pingIntervalId) {
      clearInterval(this.pingIntervalId);
      this.pingIntervalId = null;
    }
  }

  public static disconnect(): void {
    this.stopHeartbeat();
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
