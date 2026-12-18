import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { io } from "socket.io-client";
import { useAuth } from "./AuthContext";
import { apiOrigin } from "../services/api";

const LiveContext = createContext({ revision: 0, connected: false, status: "OFFLINE", socket: null });

export function LiveProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [revision, setRevision] = useState(0);
  const [connected, setConnected] = useState(false);
  const [lastEventAt, setLastEventAt] = useState(null);
  const [statusTime, setStatusTime] = useState(Date.now());
  const [socketClient, setSocketClient] = useState(null);
  const token = localStorage.getItem("dm-token");

  useEffect(() => {
    if (!isAuthenticated || !token) {
      setConnected(false);
      setLastEventAt(null);
      setSocketClient(null);
      return undefined;
    }
    const socket = io(apiOrigin, {
      auth: { token },
      reconnection: true,
      reconnectionAttempts: Infinity,
      reconnectionDelayMax: 5000
    });
    setSocketClient(socket);
    const refresh = () => {
      setRevision((value) => value + 1);
      setLastEventAt(Date.now());
    };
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
    socket.on("simulation.updated", refresh);
    socket.on("recovery.plan.created", refresh);
    socket.on("recovery.plan.approved", refresh);
    socket.on("recovery.plan.executed", refresh);
    return () => {
      socket.disconnect();
      setConnected(false);
      setSocketClient(null);
    };
  }, [isAuthenticated, token]);

  useEffect(() => {
    if (connected) return undefined;
    setStatusTime(Date.now());
    if (!lastEventAt) return undefined;
    const timer = setInterval(() => setStatusTime(Date.now()), 15000);
    return () => clearInterval(timer);
  }, [connected, lastEventAt]);

  const status = connected ? "LIVE" : lastEventAt && statusTime - lastEventAt < 5 * 60 * 1000 ? "STALE" : "OFFLINE";
  const value = useMemo(() => ({ revision, connected, status, socket: socketClient }), [revision, connected, status, socketClient]);
  return <LiveContext.Provider value={value}>{children}</LiveContext.Provider>;
}

export function useLive() {
  return useContext(LiveContext);
}
