import { createContext, useContext, useMemo, useState } from "react";
import { api, unwrap } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem("dm-user") || "null");
    } catch {
      return null;
    }
  });

  async function login(email, password) {
    const { user: nextUser, token } = unwrap(await api.post("/auth/login", { email, password }));
    localStorage.setItem("dm-token", token);
    localStorage.setItem("dm-user", JSON.stringify(nextUser));
    setUser(nextUser);
    return nextUser;
  }

  async function register(fullName, email, password) {
    const { user: nextUser, token } = unwrap(await api.post("/auth/register", { fullName, email, password }));
    localStorage.setItem("dm-token", token);
    localStorage.setItem("dm-user", JSON.stringify(nextUser));
    setUser(nextUser);
    return nextUser;
  }

  function logout() {
    localStorage.removeItem("dm-token");
    localStorage.removeItem("dm-user");
    setUser(null);
  }

  const value = useMemo(() => ({
    user,
    login,
    register,
    logout,
    isAuthenticated: Boolean(user && localStorage.getItem("dm-token"))
  }), [user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}
