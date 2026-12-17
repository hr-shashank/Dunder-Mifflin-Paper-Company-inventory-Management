import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { apiOrigin } from "../services/api";

const LiveContext = createContext({ revision: 0, socket: null, connected: false });

export function LiveProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [revision, setRevision] = useState(0);
  const [connected, setConnected] = useState(false);
  const token = localStorage.getItem("dm-token");

  useEffect(() => {
    if (!isAuthenticated || !token) return undefined;
    const socket = io(apiOrigin, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelayMax: 5000
    });
    const refresh = () => setRevision((value) => value + 1);
    socket.on("connect", () => {
      setConnected(true);
      refresh();
    });
    socket.on("disconnect", () => setConnected(false));
    socket.on("shipment.updated", refresh);
    socket.on("shipment.created", refresh);
    socket.on("shipment.alert.created", refresh);
    socket.on("shipment.alert.resolved", refresh);
    socket.on("simulation.reset", refresh);
    return () => socket.disconnect();
  }, [isAuthenticated, token]);

  const value = useMemo(() => ({ revision, connected }), [revision, connected]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  return useContext(LiveContext);
}
