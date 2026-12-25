export interface SatchelItemEntry {
  key: string;
  name: string;
  unit: string;
  qty: number;
  lastPricePkr: number;
  vendorName: string;
  stallNumber: string;
  tradeName: string;
}

export interface MarketShopState {
  version: 1;
  walletPkr: number;
  satchel: Record<string, SatchelItemEntry>;
}

export interface PurchaseResult {
  ok: boolean;
  reason?: 'insufficient_funds' | 'invalid_price';
  nextState: MarketShopState;
  itemName: string;
  pricePkr: number;
}

export const DEFAULT_WALLET_PKR = 15000;
export const MARKET_SHOP_STORAGE_KEY = 'karachi_open_world_satchel_v1';

export function createDefaultShopState(): MarketShopState {
  return {
    version: 1,
    walletPkr: DEFAULT_WALLET_PKR,
    satchel: {},
  };
}

export function buildSatchelKey(stallId: string, itemName: string): string {
  return `${stallId}::${itemName.trim().toLowerCase()}`;
}

export function formatPkr(amount: number): string {
  return `PKR ${Math.max(0, Math.round(amount)).toLocaleString('en-US')}`;
}

export function getSatchelItemCount(state: MarketShopState): number {
  let total = 0;
  for (const entry of Object.values(state.satchel)) {
    total += entry.qty;
  }
  return total;
}

export function getSatchelTotalValue(state: MarketShopState): number {
  let total = 0;
  for (const entry of Object.values(state.satchel)) {
    total += entry.qty * entry.lastPricePkr;
  }
  return total;
}

export function purchaseGoodFromState(
  state: MarketShopState,
  params: {
    stallId: string;
    stallNumber: string;
    tradeName: string;
    vendorName: string;
    name: string;
    unit: string;
    pricePkr: number;
  },
): PurchaseResult {
  const price = Math.round(params.pricePkr);
  if (!Number.isFinite(price) || price <= 0) {
    return {
      ok: false,
      reason: 'invalid_price',
      nextState: state,
      itemName: params.name,
      pricePkr: params.pricePkr,
    };
  }
  if (state.walletPkr < price) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      nextState: state,
      itemName: params.name,
      pricePkr: price,
    };
  }
  const key = buildSatchelKey(params.stallId, params.name);
  const existing = state.satchel[key];
  const nextEntry: SatchelItemEntry = existing
    ? {
        ...existing,
        qty: existing.qty + 1,
        lastPricePkr: price,
      }
    : {
        key,
        name: params.name,
        unit: params.unit,
        qty: 1,
        lastPricePkr: price,
        vendorName: params.vendorName,
        stallNumber: params.stallNumber,
        tradeName: params.tradeName,
      };

  return {
    ok: true,
    nextState: {
      version: 1,
      walletPkr: state.walletPkr - price,
      satchel: {
        ...state.satchel,
        [key]: nextEntry,
      },
    },
    itemName: params.name,
    pricePkr: price,
  };
}

export function serializeShopState(state: MarketShopState): string {
  return JSON.stringify(state);
}

export function parseShopState(raw: string | null | undefined): MarketShopState {
  if (!raw) return createDefaultShopState();
  try {
    const parsed = JSON.parse(raw) as Partial<MarketShopState>;
    if (parsed.version !== 1) return createDefaultShopState();
    const walletPkr =
      typeof parsed.walletPkr === 'number' && Number.isFinite(parsed.walletPkr) && parsed.walletPkr >= 0
        ? Math.round(parsed.walletPkr)
        : DEFAULT_WALLET_PKR;
    const satchel: Record<string, SatchelItemEntry> = {};
    if (parsed.satchel && typeof parsed.satchel === 'object') {
      for (const [k, entry] of Object.entries(parsed.satchel)) {
        if (
          entry &&
          typeof entry.name === 'string' &&
          typeof entry.unit === 'string' &&
          typeof entry.qty === 'number' &&
          entry.qty > 0 &&
          typeof entry.lastPricePkr === 'number' &&
          entry.lastPricePkr >= 0
        ) {
          satchel[k] = {
            key: k,
            name: entry.name,
            unit: entry.unit,
            qty: Math.floor(entry.qty),
            lastPricePkr: Math.round(entry.lastPricePkr),
            vendorName: typeof entry.vendorName === 'string' ? entry.vendorName : 'Merchant',
            stallNumber: typeof entry.stallNumber === 'string' ? entry.stallNumber : 'MK',
            tradeName: typeof entry.tradeName === 'string' ? entry.tradeName : 'Market Stall',
          };
        }
      }
    }
    return { version: 1, walletPkr, satchel };
  } catch {
    return createDefaultShopState();
  }
}

export class MarketShopStore {
  private state: MarketShopState;
  private readonly listeners = new Set<(state: MarketShopState) => void>();

  constructor(storageKey = MARKET_SHOP_STORAGE_KEY) {
    this.storageKey = storageKey;
    this.state = this.loadFromStorage();
  }

  private readonly storageKey: string;

  private loadFromStorage(): MarketShopState {
    if (typeof window === 'undefined' || !window.localStorage) {
      return createDefaultShopState();
    }
    try {
      return parseShopState(window.localStorage.getItem(this.storageKey));
    } catch {
      return createDefaultShopState();
    }
  }

  private saveToStorage(): void {
    if (typeof window === 'undefined' || !window.localStorage) return;
    try {
      window.localStorage.setItem(this.storageKey, serializeShopState(this.state));
    } catch {
      // Ignore storage quota errors in sandboxed iframes
    }
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  getState(): MarketShopState {
    return this.state;
  }

  subscribe(listener: (state: MarketShopState) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  buyItem(params: {
    stallId: string;
    stallNumber: string;
    tradeName: string;
    vendorName: string;
    name: string;
    unit: string;
    pricePkr: number;
  }): PurchaseResult {
    const res = purchaseGoodFromState(this.state, params);
    if (res.ok) {
      this.state = res.nextState;
      this.saveToStorage();
      this.emit();
    }
    return res;
  }

  reset(): void {
    this.state = createDefaultShopState();
    this.saveToStorage();
    this.emit();
  }
}
