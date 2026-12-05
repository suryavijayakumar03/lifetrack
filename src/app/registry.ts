import { CheckCircle2, Wallet, Heart, ShoppingBasket, type LucideIcon } from 'lucide-react';
import type { ModuleId } from '../db/types';

export interface ModuleMeta {
  id: ModuleId;
  path: string;
  color: string;
  icon: LucideIcon;
}
export const MODULES: Record<ModuleId, ModuleMeta> = {
  habits: { id: 'habits', path: '/habits', color: '#3b82f6', icon: CheckCircle2 },
  finance: { id: 'finance', path: '/finance', color: '#10b981', icon: Wallet },
  wedding: { id: 'wedding', path: '/wedding', color: '#f43f5e', icon: Heart },
  grocery: { id: 'grocery', path: '/grocery', color: '#f59e0b', icon: ShoppingBasket },
};
