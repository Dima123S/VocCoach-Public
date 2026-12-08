import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setProfileId } from "./api";
import { getStoredAttribution } from "./attribution";
import type { AuthUser } from "./types";

type AuthContextValue = {
  user: AuthUser | null;
  ready: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string, nativeLang?: string) => Promise<void>;
  logout: () => Promise<void>;
  updateAccount: (payload: {
    name: string;
    email?: string;
    currentPassword?: string;
    newPassword?: string;
  }) => Promise<void>;
  deleteAccount: (payload: { currentPassword?: string; confirmEmail?: string }) => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    api
      .me()
      .then((data) => setUser(data.user))
      .catch(() => setUser(null))
      .finally(() => setReady(true));
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      ready,
      async login(email: string, password: string) {
        const data = await api.login({ email, password });
        setUser(data.user);
      },
      async register(name: string, email: string, password: string, nativeLang?: string) {
        const data = await api.register({
          name,
          email,
          password,
          nativeLang,
          attribution: getStoredAttribution(),
        });
        setUser(data.user);
      },
      async logout() {
        await api.logout();
        setProfileId(null);
        setUser(null);
      },
      async updateAccount(payload) {
        const data = await api.updateAccount(payload);
        setUser(data.user);
      },
      async deleteAccount(payload) {
        await api.deleteAccount(payload);
        setProfileId(null);
        setUser(null);
      },
    }),
    [user, ready],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (value === null) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return value;
}
