export const local = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* özel mod */ } },
  del(k: string) { try { localStorage.removeItem(k); } catch { /* özel mod */ } },
};
