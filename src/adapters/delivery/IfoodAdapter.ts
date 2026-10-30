// src/adapters/delivery/IfoodAdapter.ts

import { BaseDeliveryAdapter } from './BaseAdapter';
import {
  DeliveryCredentials,
  DeliveryQuote,
  DeliveryQuoteRequest,
  OrderPayload,
  CreatedOrder,
  OrderStatus,
} from './types';
import { DeliveryPlatformManager } from '../../modules/delivery/DeliveryPlatformManager';

export class IfoodAdapter extends BaseDeliveryAdapter {
  readonly platformId = 'ifood';
  readonly displayName = 'iFood';

  async healthCheck(credentials: DeliveryCredentials) {
    // Use existing centralized auth endpoint to validate credentials
    try {
      const result = await DeliveryPlatformManager.authenticateIfoodCentralized();
      return { ok: result.status === 'AUTHORIZED', mode: 'production' as const, message: result.message };
    } catch (e) {
      return { ok: false, message: (e as Error).message, mode: 'pending' as const };
    }
  }
  async getQuote(credentials: DeliveryCredentials, request: DeliveryQuoteRequest): Promise<DeliveryQuote> {
    // iFood Marketplace API does not expose delivery fee via public endpoint
    return {
      platformId: this.platformId,
      deliveryFee: null,
      available: false,
    };
  }

  async createOrder(credentials: DeliveryCredentials, order: OrderPayload): Promise<CreatedOrder> {
    // The backend already exposes a sync-catalog endpoint; for order creation we would need a dedicated endpoint.
    // Placeholder implementation – replace with real API call when available.
    throw new Error('createOrder not implemented for iFood yet');
  }

  async getOrderStatus(credentials: DeliveryCredentials, platformOrderId: string): Promise<OrderStatus> {
    // Placeholder – real implementation should call backend order status endpoint.
    throw new Error('getOrderStatus not implemented for iFood yet');
  }
}
