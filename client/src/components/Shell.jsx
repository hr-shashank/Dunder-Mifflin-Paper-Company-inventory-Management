import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import {
  Activity, AlertTriangle, Bell, Boxes, ChevronDown, CircleUserRound, House, LayoutDashboard,
  LogOut, MapPinned, Menu, Moon, PackageCheck, Search, Sun, TrendingUp, Warehouse
} from "lucide-react";
import { api, getErrorMessage, unwrap } from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLive } from "../context/LiveContext";
import InventoryAssistant from "./InventoryAssistant";

const navigation = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { to: "/shipments", label: "Shipments", icon: Boxes },
  { to: "/map", label: "Live map", icon: MapPinned },
  { to: "/alerts", label: "Alerts", icon: AlertTriangle },
  { to: "/inventory-predictor", label: "Inventory predictor", icon: TrendingUp, roles: ["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"] },
  { to: "/recovery", label: "Recovery center", icon: Activity, roles: ["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"] },
  { to: "/suppliers", label: "Suppliers", icon: PackageCheck },
  { to: "/warehouses", label: "Warehouses", icon: Warehouse }
];

export default function Shell() {
  const { user, logout } = useAuth();
  const { revision, status } = useLive();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() => window.matchMedia("(max-width: 767px)").matches);
  const [search, setSearch] = useState("");
  const [unread, setUnread] = useState(0);
  const [error, setError] = useState("");
  const [darkMode, setDarkMode] = useState(() => document.documentElement.dataset.theme === "dark");
  const [profileOpen, setProfileOpen] = useState(false);
  const searchInputRef = useRef(null);
  const mobileMenuButtonRef = useRef(null);
  const firstNavigationLinkRef = useRef(null);
  const wasSidebarOpen = useRef(false);
  const canOperate = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);

  function toggleTheme() {
    const nextDarkMode = !darkMode;
    setDarkMode(nextDarkMode);
    document.documentElement.dataset.theme = nextDarkMode ? "dark" : "light";
    localStorage.setItem("dm-theme", nextDarkMode ? "dark" : "light");
  }

  useEffect(() => {
    api.get("/notifications")
      .then((response) => {
        const { notifications } = unwrap(response);
        setUnread(notifications.filter((item) => !item.isRead && !item.resolvedAt).length);
        setError("");
      })
      .catch((requestError) => setError(getErrorMessage(requestError)));
  }, [revision]);

  useEffect(() => {
    function handleCommandKey(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
      if (event.key === "Escape") {
        setProfileOpen(false);
        setSidebarOpen(false);
      }
    }

    window.addEventListener("keydown", handleCommandKey);
    return () => window.removeEventListener("keydown", handleCommandKey);
  }, []);

  useEffect(() => {
    setSidebarOpen(false);
    setProfileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const mediaQuery = window.matchMedia("(max-width: 767px)");
    function updateMobileViewport() {
      setIsMobileViewport(mediaQuery.matches);
      if (!mediaQuery.matches) setSidebarOpen(false);
    }

    mediaQuery.addEventListener("change", updateMobileViewport);
    return () => mediaQuery.removeEventListener("change", updateMobileViewport);
  }, []);

  useEffect(() => {
    if (isMobileViewport && sidebarOpen) firstNavigationLinkRef.current?.focus();
    else if (isMobileViewport && wasSidebarOpen.current) mobileMenuButtonRef.current?.focus();
    wasSidebarOpen.current = sidebarOpen;
  }, [isMobileViewport, sidebarOpen]);

  function submitSearch(event) {
    event.preventDefault();
    const value = search.trim();
    if (value) navigate(`/shipments?search=${encodeURIComponent(value)}`);
  }

  const visibleNavigation = navigation.filter((item) => !item.roles || item.roles.includes(user?.role));
  const items = canOperate
    ? [...visibleNavigation, { to: "/simulation", label: "Simulation", icon: Activity }]
    : visibleNavigation;
  const mobileItems = items.filter(({ to }) => ["/dashboard", "/shipments", "/map", "/alerts"].includes(to));
  const roleLabel = String(user?.role || "").replaceAll("_", " ");

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      {sidebarOpen && <button className="mobile-backdrop" aria-label="Close menu" onClick={() => setSidebarOpen(false)} />}
      <aside id="workspace-navigation" className={`sidebar ${sidebarOpen ? "sidebar-open" : ""}`} aria-label="Workspace navigation" aria-hidden={isMobileViewport ? !sidebarOpen : undefined}>
        <div className="workspace-label">WORKSPACE</div>
        <nav className="side-nav">
          {items.map(({ to, label, icon: Icon, end }, index) => (
            <NavLink key={to} to={to} end={end} title={label} aria-label={label} tabIndex={isMobileViewport && !sidebarOpen ? -1 : undefined} ref={index === 0 ? firstNavigationLinkRef : undefined} onClick={() => setSidebarOpen(false)} className={({ isActive }) => `nav-link ${isActive ? "active" : ""}`}>
              <Icon size={18} strokeWidth={1.8} /><span>{label}</span>
              {label === "Alerts" && unread > 0 && <span className="nav-count">{unread}</span>}
            </NavLink>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="user-card">
            <div className="avatar">{user?.fullName?.split(" ").map((part) => part[0]).join("").slice(0, 2).toUpperCase() || "DM"}</div>
            <div className="user-meta"><strong>{user?.fullName}</strong><span>{roleLabel.toLowerCase()}</span></div>
            <button className="icon-button" title="Sign out" tabIndex={isMobileViewport && !sidebarOpen ? -1 : undefined} onClick={logout}><LogOut size={17} /></button>
          </div>
        </div>
      </aside>
      <main className="main-area" id="main-content">
        <header className="topbar">
          <button ref={mobileMenuButtonRef} className="icon-button mobile-menu" aria-label="Open menu" aria-expanded={sidebarOpen} aria-controls="workspace-navigation" onClick={() => setSidebarOpen(true)}><Menu size={20} /></button>
          <div className="command-brand" aria-label="Dunder Mifflin Paper Company">
            <div className="brand-mark">DM</div>
            <div className="brand-wordmark"><strong>Dunder Mifflin</strong><span>PAPER COMPANY</span></div>
          </div>
          <div className={`connection-status is-${status.toLowerCase()}`} aria-live="polite" title={`System connection: ${status.toLowerCase()}`}>
            <span className="connection-dot" />{status}
          </div>
          <form className="global-search" onSubmit={submitSearch}>
            <Search size={17} />
            <input ref={searchInputRef} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search tracking ID, order or product…" aria-label="Search shipments (Control or Command + K)" />
            <kbd aria-hidden="true">⌘ K</kbd>
          </form>
          <div className="topbar-actions">
            {error && <span className="topbar-error" title={error}>Alerts unavailable</span>}
            <button className="icon-button" aria-label={`Switch to ${darkMode ? "light" : "dark"} mode`} title={`Switch to ${darkMode ? "light" : "dark"} mode`} onClick={toggleTheme}>
              {darkMode ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button className="icon-button notification-button" aria-label={`${unread} unread alerts`} onClick={() => navigate("/alerts")}>
              <Bell size={19} />{unread > 0 && <span className="notification-count">{unread > 99 ? "99+" : unread}</span>}
            </button>
            <div className="topbar-divider" />
            <div className="topbar-profile">
              <button className="topbar-user" aria-haspopup="menu" aria-expanded={profileOpen} onClick={() => setProfileOpen((open) => !open)}>
                <CircleUserRound size={18} />
                <span className="topbar-user-name">{user?.fullName?.split(" ")[0]}</span>
                <span className="role-badge">{roleLabel}</span>
                <ChevronDown size={14} />
              </button>
              {profileOpen && (
                <div className="profile-menu" role="menu" aria-label="User menu">
                  <span>{user?.fullName}</span>
                  <small>{roleLabel}</small>
                  <button role="menuitem" onClick={logout}><LogOut size={15} /> Sign out</button>
                </div>
              )}
            </div>
          </div>
        </header>
        <div className="route-content">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              className="route-transition"
              key={location.pathname}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.35, ease: "easeOut" }}
            >
              <Outlet />
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
      <nav className="mobile-bottom-bar" aria-label="Primary navigation">
        {mobileItems.map(({ to, label, icon: Icon }) => (
          <NavLink key={to} to={to} aria-label={label} className={({ isActive }) => `mobile-bottom-link ${isActive ? "active" : ""}`}>
            <Icon size={18} /><span>{label === "Live map" ? "Map" : label}</span>
          </NavLink>
        ))}
      </nav>
      {["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"].includes(user?.role) && <InventoryAssistant />}
    </div>
  );
}
