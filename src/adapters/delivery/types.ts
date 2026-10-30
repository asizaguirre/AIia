// src/adapters/delivery/types.ts

export type PlatformId =
  | 'ifood'
  | '99food'
  | 'rappi'
  | 'uber_eats'
  | 'keeta'
  | string; // permite futuras plataformas

export interface DeliveryCredentials {
  merchantId?: string;
  clientId?: string;
  clientSecret?: string;
  accessToken?: string;
  // campos genéricos — cada adapter usa o que precisar
  [key: string]: any;
}

export interface DeliveryQuoteRequest {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  orderValue?: number;
  items?: Array<{ id: string; quantity: number; price: number }>;
}

export interface DeliveryQuote {
  platformId: PlatformId;
  deliveryFee: number | null; // null = API não fornece cotação
  estimatedMinutes?: number | null;
  available: boolean;
  raw?: any; // resposta original (debug)
}

export interface OrderPayload {
  externalId: string;
  customer: {
    name: string;
    phone?: string;
    document?: string;
  };
  items: Array<{
    id: string;
    name: string;
    quantity: number;
    price: number;
    observations?: string;
  }>;
  deliveryAddress: {
    street: string;
    number: string;
    complement?: string;
    neighborhood: string;
    city: string;
    state: string;
    zipCode: string;
    lat?: number;
    lng?: number;
  };
  paymentMethod: string;
  total: number;
  observations?: string;
}

export interface CreatedOrder {
  platformOrderId: string;
  status: string;
  deliveryFee?: number;
  raw?: any;
}

export interface OrderStatus {
  platformOrderId: string;
  status: 'received' | 'confirmed' | 'preparing' | 'ready' | 'on_the_way' | 'delivered' | 'cancelled';
  driverName?: string;
  driverPhone?: string;
  estimatedArrival?: string;
  raw?: any;
}

/**
 * Contrato que TODO adapter deve implementar.
 * Nenhuma plataforma pode ter métodos extras obrigatórios.
 */
export interface DeliveryPlatformAdapter {
  readonly platformId: PlatformId;
  readonly displayName: string;

  /** Verifica se as credenciais estão válidas e a integração está ativa */
  healthCheck(credentials: DeliveryCredentials): Promise<{
    ok: boolean;
    message?: string;
    mode?: 'production' | 'sandbox' | 'pending';
  }>;

  /** Obtém cotação de frete (quando a API oficial permitir) */
  getQuote(
    credentials: DeliveryCredentials,
    request: DeliveryQuoteRequest
  ): Promise<DeliveryQuote>;

  /** Cria / envia o pedido para a plataforma */
  createOrder(
    credentials: DeliveryCredentials,
    order: OrderPayload
  ): Promise<CreatedOrder>;

  /** Consulta status atual do pedido */
  getOrderStatus(
    credentials: DeliveryCredentials,
    platformOrderId: string
  ): Promise<OrderStatus>;

  /** Cancela o pedido (quando a plataforma permitir) */
  cancelOrder?(
    credentials: DeliveryCredentials,
    platformOrderId: string,
    reason?: string
  ): Promise<void>;
}
