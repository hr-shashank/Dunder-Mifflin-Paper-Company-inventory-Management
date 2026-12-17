import { useEffect, useState } from "react";
import { NavLink, Outlet, useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, Bell, Boxes, ChevronDown, CircleUserRound, LayoutDashboard,
  LogOut, MapPinned, Menu, PackageCheck, Search, Warehouse, X
} from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../context/LiveContext";

const navigation = [
  { to: "/", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/shipments", label: "Shipments", icon: Boxes },
  { to: "/map", label: "Live map", icon: MapPinned },
  { to: "/alerts", label: "Alerts", icon: AlertTriangle },
  { to: "/suppliers", label: "Suppliers", icon: PackageCheck },
  { to: "/warehouses", label: "Warehouses", icon: Warehouse }
];

export default function Shell() {
  const { user, logout } = useAuth();
  const { revision, connected } = useLive();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const canOperate = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);

  useEffect(() => {
    api.get("/notifications")
      .then((response) => {
        const { notifications } = unwrap(response);
        setUnread(notifications.filter((item) => !item.isRead && !item.resolvedAt).length);
        setError("");
      })
      .catch((requestError) => setError(getErrorMessage(requestError)));
  }, [revision]);

  function submitSearch(event) {
    event.preventDefault();
    const value = search.trim();
    if (value) navigate(`/shipments?search=${encodeURIComponent(value)}`);
  }

  const items = canOperate
    ? [...navigation, { to: "/simulation", label: "Simulation", icon: Activity }]
    : navigation;

  return (
    <div className="app-shell">
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
          <div className="brand-mark">DM</div>
          <div><strong>Dunder Mifflin</strong><span>Shipment operations</span></div>
          <button className="icon-button mobile-close" onClick={() => setSidebarOpen(false)} aria-label="Close menu"><X size={18} /></button>
        </div>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          {items.map(({ to, label, icon: Icon, end }) => (
            <NavLink key={to} to={to} end={end} onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {label === "Alerts" && unread > 0 && <span className="nav-count">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className={`connection ${connected ? "online" : ""}`}><span className="connection-dot" />{connected ? "Live updates connected" : "Reconnecting to live updates"}</div>
          <div className="user-card">
            <div className="avatar">{user?.fullName?.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "DM"}</div>
            <div className="user-meta"><strong>{user?.fullName}</strong><span>{String(user?.role || "").replaceAll("_", " ").toLowerCase()}</span></div>
            <button className="icon-button" title="Sign out" onClick={logout}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>
      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open menu" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <form className="global-search" onSubmit={submitSearch}>
            <Search size={17} />
            <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracking ID, order or product…" aria-label="Search shipments" />
            <kbd>Enter</kbd>
          </form>
          <div className="topbar-actions">
            {error && <span className="topbar-error" title={error}>Alerts unavailable</span>}
            <button className="icon-button notification-button" aria-label={`${unread} unread alerts`} onClick={() => navigate("/alerts")}>
              <Bell size={19} />{unread > 0 && <span className="notification-dot" />}
            </button>
            <div className="topbar-divider" />
            <div className="topbar-user"><CircleUserRound size={18} /><span>{user?.fullName?.split(" ")[0]}</span><ChevronDown size={14} /></div>
          </div>
        </header>
        <div className="route-content"><Outlet /></div>
      </main>
    </div>
  );
}
