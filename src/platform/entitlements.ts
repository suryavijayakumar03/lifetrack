/**
 * Entitlements = access rights to a module. Separate from:
 *  - activation (the user's choice to show a module), and
 *  - data (records, which are never deleted by access changes).
 *
 * The public web edition grants every module for free. A future native edition can
 * plug in a StoreKit / Play Billing provider behind the same interface.
 */
import type { ModuleId } from '../db/types';

export type AccessStatus = 'granted' | 'not_owned' | 'pending' | 'revoked';

export interface Access {
  module: ModuleId;
  status: AccessStatus;
  source: 'free_edition' | 'store' | 'none';
  /** Last time the grant was verified with the store (ISO). */
  verifiedAt?: string;
  /** Display price, only when a real price exists. */
  price?: string;
}

export type PurchaseOutcome = 'granted' | 'pending' | 'cancelled' | 'failed' | 'offline';

export interface EntitlementProvider {
  readonly edition: 'free' | 'native-paid';
  getAccess(module: ModuleId): Promise<Access>;
  purchase(module: ModuleId): Promise<PurchaseOutcome>;
  /** Restore purchases (access rights). Never restores personal records. */
  restore(): Promise<Access[]>;
}

export class FreeEditionProvider implements EntitlementProvider {
  readonly edition = 'free' as const;
  async getAccess(module: ModuleId): Promise<Access> {
    return { module, status: 'granted', source: 'free_edition' };
  }
  async purchase(): Promise<PurchaseOutcome> {
    return 'granted';
  }
  async restore(): Promise<Access[]> {
    return (['habits', 'finance', 'wedding', 'grocery'] as ModuleId[]).map((m) => ({ module: m, status: 'granted', source: 'free_edition' }));
  }
}

/** Offline grace rule for the future paid edition: a verified grant stays usable offline. */
export const OFFLINE_GRACE_DAYS = 45;

export interface StoreTransaction {
  module: ModuleId;
  state: 'pending' | 'purchased' | 'cancelled' | 'refunded' | 'revoked';
  verified: boolean;
  acknowledged: boolean;
  at: string;
}

/**
 * Simulated store used in tests to exercise purchase states. Not shipped as a
 * selectable provider in the public build.
 */
export class SimulatedStoreProvider implements EntitlementProvider {
  readonly edition = 'native-paid' as const;
  online = true;
  next: StoreTransaction['state'] = 'purchased';
  private ledger = new Map<ModuleId, StoreTransaction>();
  private cache = new Map<ModuleId, Access>();

  constructor(private now: () => Date = () => new Date()) {}

  async getAccess(module: ModuleId): Promise<Access> {
    if (this.online) return this.reconcile(module);
    const cached = this.cache.get(module);
    if (!cached || cached.status !== 'granted' || !cached.verifiedAt) return cached ?? { module, status: 'not_owned', source: 'none' };
    const ageDays = (this.now().getTime() - new Date(cached.verifiedAt).getTime()) / 86_400_000;
    return ageDays <= OFFLINE_GRACE_DAYS ? cached : { ...cached, status: 'pending' };
  }

  private reconcile(module: ModuleId): Access {
    const tx = this.ledger.get(module);
    let access: Access;
    if (!tx || tx.state === 'cancelled') access = { module, status: 'not_owned', source: 'none', price: 'store price' };
    else if (tx.state === 'pending') access = { module, status: 'pending', source: 'store' };
    else if (tx.state === 'refunded' || tx.state === 'revoked') access = { module, status: 'revoked', source: 'store' };
    else if (tx.verified) {
      tx.acknowledged = true; // finish / acknowledge only after a verified grant
      access = { module, status: 'granted', source: 'store', verifiedAt: this.now().toISOString() };
    } else access = { module, status: 'pending', source: 'store' };
    this.cache.set(module, access);
    return access;
  }

  async purchase(module: ModuleId): Promise<PurchaseOutcome> {
    if (!this.online) return 'offline';
    const state = this.next;
    this.ledger.set(module, { module, state, verified: state === 'purchased', acknowledged: false, at: this.now().toISOString() });
    const a = this.reconcile(module);
    if (state === 'cancelled') return 'cancelled';
    return a.status === 'granted' ? 'granted' : 'pending';
  }

  /** Simulate the store completing a pending purchase, or a refund/revocation. */
  storeEvent(module: ModuleId, state: StoreTransaction['state']): void {
    const tx = this.ledger.get(module);
    this.ledger.set(module, { module, state, verified: state === 'purchased', acknowledged: tx?.acknowledged ?? false, at: this.now().toISOString() });
  }

  isAcknowledged(module: ModuleId): boolean {
    return this.ledger.get(module)?.acknowledged ?? false;
  }

  async restore(): Promise<Access[]> {
    if (!this.online) return [...this.cache.values()];
    return [...this.ledger.keys()].map((m) => this.reconcile(m));
  }

  /** Simulates reinstall: local cache cleared, ledger lives at the store. */
  clearLocalCache(): void {
    this.cache.clear();
  }
}

export const entitlements: EntitlementProvider = new FreeEditionProvider();
