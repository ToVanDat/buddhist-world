import { create } from "zustand";

interface AuthUser { id: string; username: string; role: "player" | "moderator" | "admin"; displayName?: string }
interface AuthState {
  accessToken: string | null;
  user: AuthUser | null;
  ready: boolean;
  init: () => Promise<void>;
  refresh: () => Promise<boolean>;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setDisplayName: (displayName: string) => void;
}

async function post(path: string, body?: unknown) {
  const res = await fetch(`/api/auth${path}`, {
    method: "POST", credentials: "include",
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = res.status === 204 ? {} : await res.json().catch(() => ({}));
  return { ok: res.ok, data: data as any };
}

// React StrictMode can mount effects twice in development. Share one refresh request
// so rotating refresh cookies are never consumed concurrently by duplicate init calls.
let initPromise: Promise<void> | null = null;
let authGeneration = 0;
let refreshPromise: { generation: number; promise: Promise<boolean> } | null = null;

export const useAuth = create<AuthState>()((set, get) => ({
  accessToken: null, user: null, ready: false,
  async init() {
    if (get().ready) return;
    if (!initPromise) {
      const generationAtStart = authGeneration;
      initPromise = (async () => {
        try {
          await get().refresh();
        } catch {
          // An initialization refresh must not erase a login that completed meanwhile.
          if (authGeneration === generationAtStart) set({ accessToken: null, user: null });
        } finally {
          set({ ready: true });
        }
      })();
    }
    await initPromise;
  },
  async refresh() {
    const generation = authGeneration;
    if (refreshPromise?.generation === generation) return refreshPromise.promise;
    const pending = (async () => {
      const { ok, data } = await post("/refresh");
      if (authGeneration !== generation) return false;
      if (ok) {
        set((state) => ({
          accessToken: data.accessToken,
          user: { ...data.user, displayName: state.user?.id === data.user.id ? state.user?.displayName : undefined },
        }));
        return true;
      }
      set({ accessToken: null, user: null });
      return false;
    })();
    const request = { generation, promise: pending };
    refreshPromise = request;
    try {
      return await pending;
    } finally {
      if (refreshPromise === request) refreshPromise = null;
    }
  },
  async login(email, password) {
    const generation = ++authGeneration;
    const { ok, data } = await post("/login", { email, password });
    if (!ok) throw new Error(data.error ?? "Đăng nhập thất bại.");
    if (authGeneration === generation) set({ accessToken: data.accessToken, user: data.user });
  },
  async register(email, username, password) {
    const generation = ++authGeneration;
    const { ok, data } = await post("/register", { email, username, password });
    if (!ok) throw new Error(data.fields ? (Object.values(data.fields) as string[][]).flat().join(" ") : data.error ?? "Đăng ký thất bại.");
    if (authGeneration === generation) set({ accessToken: data.accessToken, user: data.user });
  },
  setDisplayName(displayName) { set((state) => state.user ? { user: { ...state.user, displayName } } : state); },
  async logout() {
    const generation = ++authGeneration;
    await post("/logout");
    // Do not let a slower logout response clear a newer login.
    if (authGeneration === generation) set({ accessToken: null, user: null });
  },
}));
