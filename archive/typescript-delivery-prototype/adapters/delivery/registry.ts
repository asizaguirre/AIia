// src/adapters/delivery/registry.ts

import { DeliveryPlatformAdapter } from './types';
import { IfoodAdapter } from './IfoodAdapter';
import { UberEatsAdapter } from './UberEatsAdapter';
// Placeholder imports for future adapters – they can be added later
// import { RappiAdapter } from './RappiAdapter';
// import { NinetyNineFoodAdapter } from './NinetyNineFoodAdapter';
// import { KeetaAdapter } from './KeetaAdapter';

const adapters: Record<string, DeliveryPlatformAdapter> = {
  ifood: new IfoodAdapter(),
  uber_eats: new UberEatsAdapter(),
  // rappi: new RappiAdapter(),
  // '99food': new NinetyNineFoodAdapter(),
  // keeta: new KeetaAdapter(),
};

export function getAdapter(platformId: string): DeliveryPlatformAdapter {
  const adapter = adapters[platformId];
  if (!adapter) {
    throw new Error(`Plataforma não suportada: ${platformId}`);
  }
  return adapter;
}

export function getAllAdapters(): DeliveryPlatformAdapter[] {
  return Object.values(adapters);
}

export function registerAdapter(adapter: DeliveryPlatformAdapter): void {
  adapters[adapter.platformId] = adapter;
}
