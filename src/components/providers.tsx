"use client";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { Actor } from "@/domain/model";
import { api, ApiError } from "./api-client";
const AuthContext = createContext<{
  user: Actor | null;
  loading: boolean;
  setUser: (user: Actor | null) => void;
  sessionError: string;
  retrySession: () => void;
}>({
  user: null,
  loading: true,
  setUser: () => {},
  sessionError: "",
  retrySession: () => {},
});
export function Providers({ children }: { children: React.ReactNode }) {
  const [user, setUserState] = useState<Actor | null>(null);
  const [loading, setLoading] = useState(true);
  const [sessionError, setSessionError] = useState("");
  const version = useRef(0);
  const setUser = useCallback((next: Actor | null) => {
    // A late startup response must never undo an explicit login or logout.
    version.current++;
    setUserState(next);
    setSessionError("");
    setLoading(false);
  }, []);
  const refresh = useCallback(async (signal?: AbortSignal) => {
    const current = ++version.current;
    const active = () => !signal?.aborted && current === version.current;
    setLoading(true);
    setSessionError("");
    try {
      const result = await api<{ user: Actor }>("/api/session", { signal });
      if (active()) setUserState(result.user);
    } catch (error) {
      if (active()) {
        if (error instanceof ApiError && error.status === 401)
          setUserState(null);
        else setSessionError((error as Error).message);
      }
    } finally {
      if (active()) setLoading(false);
    }
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    void refresh(controller.signal);
    return () => controller.abort();
  }, [refresh]);
  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        setUser,
        sessionError,
        retrySession: () => void refresh(),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
