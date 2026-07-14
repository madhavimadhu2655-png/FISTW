import { create } from "zustand";

export interface CurrentUser {
  id: string;
  username: string;
  displayName: string;
  isAdmin?: boolean;
}

interface AuthState {
  user: CurrentUser | null;
  accessToken: string | null;
  refreshToken: string | null;
  hydrated: boolean;
  setSession: (user: CurrentUser, accessToken: string, refreshToken: string) => void;
  setAccessToken: (accessToken: string) => void;
  setUser: (user: CurrentUser) => void;
  clear: () => void;
  hydrate: () => void;
}

// Deliberately not using localStorage inside artifacts/demos, but this is a
// real Next.js app (not a claude.ai artifact), so browser storage is fine
// and expected here for session persistence across reloads.
export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  accessToken: null,
  refreshToken: null,
  hydrated: false,

  setSession: (user, accessToken, refreshToken) => {
    localStorage.setItem("ns_user", JSON.stringify(user));
    localStorage.setItem("ns_access", accessToken);
    localStorage.setItem("ns_refresh", refreshToken);
    set({ user, accessToken, refreshToken });
  },

  setAccessToken: (accessToken) => {
    localStorage.setItem("ns_access", accessToken);
    set({ accessToken });
  },

  setUser: (user) => {
    localStorage.setItem("ns_user", JSON.stringify(user));
    set({ user });
  },

  clear: () => {
    localStorage.removeItem("ns_user");
    localStorage.removeItem("ns_access");
    localStorage.removeItem("ns_refresh");
    set({ user: null, accessToken: null, refreshToken: null });
  },

  hydrate: () => {
    if (typeof window === "undefined") return;
    const rawUser = localStorage.getItem("ns_user");
    const accessToken = localStorage.getItem("ns_access");
    const refreshToken = localStorage.getItem("ns_refresh");
    set({
      user: rawUser ? JSON.parse(rawUser) : null,
      accessToken,
      refreshToken,
      hydrated: true,
    });
  },
}));
