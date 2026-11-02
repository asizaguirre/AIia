// src/adapters/delivery/UberEatsAdapter.ts

import { BaseDeliveryAdapter } from './BaseAdapter';
import {
  DeliveryCredentials,
  DeliveryQuote,
  DeliveryQuoteRequest,
  OrderPayload,
  CreatedOrder,
  OrderStatus,
} from './types';

export class UberEatsAdapter extends BaseDeliveryAdapter {
  readonly platformId = 'uber_eats';
  readonly displayName = 'Uber Eats';

  async healthCheck(credentials: DeliveryCredentials) {
    if (!credentials.clientId || !credentials.clientSecret) {
      return { ok: false, message: 'Client ID / Secret não configurados', mode: 'pending' as const };
    }
    // TODO: real health‑check endpoint (e.g., token validation)
    return { ok: true, mode: 'sandbox' as const };
  }

  async getQuote(credentials: DeliveryCredentials, request: DeliveryQuoteRequest): Promise<DeliveryQuote> {
    // Uber Eats sandbox does not return real fee; placeholder indicating indisponível
    return {
      platformId: this.platformId,
      deliveryFee: null,
      available: false,
    };
  }

  async createOrder(credentials: DeliveryCredentials, order: OrderPayload): Promise<CreatedOrder> {
    // Placeholder – replace with actual Uber Eats order API call
    throw new Error('createOrder not implemented for Uber Eats yet');
  }

  async getOrderStatus(credentials: DeliveryCredentials, platformOrderId: string): Promise<OrderStatus> {
    // Placeholder – replace with actual status API call
    throw new Error('getOrderStatus not implemented for Uber Eats yet');
  }
}
