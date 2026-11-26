"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { Actor } from "@/domain/model";
import { api } from "./api-client";
const AuthContext = createContext<{
  user: Actor | null;
  loading: boolean;
  setUser: (user: Actor | null) => void;
}>({ user: null, loading: true, setUser: () => {} });
export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Actor | null>(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let alive = true;
    api<{ user: Actor }>("/api/session")
      .then((r) => {
        if (alive) setUser(r.user);
      })
      .catch(() => {})
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <AuthContext.Provider value={{ user, loading, setUser }}>
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
