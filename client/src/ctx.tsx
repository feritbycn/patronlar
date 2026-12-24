import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { BusinessView, GameState, Gain } from '@ps/game';

export type Tab = 'home' | 'biz' | 'trade' | 'clan' | 'profile';
export type BizTab = 'is' | 'stok' | 'kadro' | 'gelistir' | 'finans';
export interface Route { tab: Tab; biz?: string; bizTab?: BizTab; page?: 'new' | 'ledger' | 'map' | 'city'; city?: string }
export interface Ctx {
  s: GameState; busy: string | null;
  /** Sunucu saatine göre şimdi. */
  now: () => number;
  act: (name: string, body?: object, ok?: string) => Promise<boolean>;
  route: Route; go: (r: Route) => void; back: () => void;
  sheet: (n: ReactNode | null) => void; toast: (m: string, bad?: boolean) => void; signOut: () => void; accept: (s: GameState) => void;
}
export const GameCtx = createContext<Ctx>(null as unknown as Ctx);
export const useGame = () => useContext(GameCtx);
/** Geri sayım gösteren bileşenler için hafif saat; sekme gizliyken durur. */
export function useTick(ms = 1000) {
  const [, set] = useState(0);
  useEffect(() => { const i = setInterval(() => { if (!document.hidden) set((x) => x + 1); }, ms); return () => clearInterval(i); }, [ms]);
}
export type Biz = BusinessView;
/** Sunucunun onayladığı kazançlar; sahne bunları dinler. */
const ears = new Set<(g: Gain) => void>(), heard = new Set<string>();
export const onGain = (f: (g: Gain) => void) => { ears.add(f); return () => { ears.delete(f); }; };
export const tellGains = (l: Gain[]) => { for (const g of l) { if (heard.has(g.id)) continue; if (heard.size > 500) heard.clear(); heard.add(g.id); ears.forEach((f) => f(g)); } };
