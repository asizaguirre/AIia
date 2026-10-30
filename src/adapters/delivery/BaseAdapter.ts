// src/adapters/delivery/BaseAdapter.ts

import {
  DeliveryPlatformAdapter,
  DeliveryCredentials,
  DeliveryQuote,
  DeliveryQuoteRequest,
  OrderPayload,
  CreatedOrder,
  OrderStatus,
} from './types';

export abstract class BaseDeliveryAdapter implements DeliveryPlatformAdapter {
  abstract readonly platformId: string;
  abstract readonly displayName: string;

  abstract healthCheck(
    credentials: DeliveryCredentials
  ): Promise<{
    ok: boolean;
    message?: string;
    mode?: 'production' | 'sandbox' | 'pending';
  }>;

  abstract getQuote(
    credentials: DeliveryCredentials,
    request: DeliveryQuoteRequest
  ): Promise<DeliveryQuote>;

  // Métodos padrão que podem ser sobrescritos pelos adapters concretos
  async createOrder(
    credentials: DeliveryCredentials,
    order: OrderPayload
  ): Promise<CreatedOrder> {
    throw new Error(`${this.displayName}: createOrder não implementado`);
  }

  async getOrderStatus(
    credentials: DeliveryCredentials,
    platformOrderId: string
  ): Promise<OrderStatus> {
    throw new Error(`${this.displayName}: getOrderStatus não implementado`);
  }

  async cancelOrder(
    credentials: DeliveryCredentials,
    platformOrderId: string,
    reason?: string
  ): Promise<void> {
    // cancelamento opcional – por padrão não suportado
    throw new Error(`${this.displayName}: cancelOrder não suportado`);
  }
}
