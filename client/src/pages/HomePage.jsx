import { Link } from "react-router-dom";
import {
  Activity, AlertTriangle, ArrowRight, Boxes, LayoutDashboard, MapPinned,
  PackageCheck, TrendingUp, Warehouse
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { PageHeader } from "../components/UI";

const routes = [
  {
    to: "/dashboard",
    label: "Dashboard",
    description: "Shipment totals, status distribution, and recent activity.",
    icon: LayoutDashboard
  },
  {
    to: "/shipments",
    label: "Shipments",
    description: "Search shipments, review delivery status, and open details.",
    icon: Boxes
  },
  {
    to: "/map",
    label: "Live map",
    description: "View shipment positions, routes, warehouses, and suppliers.",
    icon: MapPinned
  },
  {
    to: "/alerts",
    label: "Alerts",
    description: "Review delivery delays and shipment tracking alerts.",
    icon: AlertTriangle
  },
  {
    to: "/inventory-predictor",
    label: "Inventory predictor",
    description: "Predict shortages, review stock coverage, and plan reorder quantities.",
    icon: TrendingUp,
    roles: ["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"]
  },
  {
    to: "/suppliers",
    label: "Suppliers",
    description: "Browse supplier details; managers can compare delivery performance and reliability.",
    icon: PackageCheck
  },
  {
    to: "/warehouses",
    label: "Warehouses",
    description: "Browse warehouse locations and operational status.",
    icon: Warehouse
  }
];

export default function HomePage() {
  const { user } = useAuth();
  const canOperate = ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role);
  const visibleRoutes = routes
    .filter((route) => !route.roles || route.roles.includes(user?.role))
    .map(({ roles, ...route }) => route);
  const availableRoutes = canOperate
    ? [...visibleRoutes, {
      to: "/simulation",
      label: "Live simulation",
      description: "Start, pause, or reset movement for demo shipments.",
      icon: Activity
    }]
    : visibleRoutes;

  return (
    <div className="page home-page">
      <PageHeader
        eyebrow="WORKSPACE HOME"
        title={`Welcome${user?.fullName ? `, ${user.fullName.split(" ")[0]}` : ""}`}
        description="Choose a workspace to continue."
      />
      <section className="home-route-grid" aria-label="Workspace routes">
        {availableRoutes.map(({ to, label, description, icon: Icon }) => (
          <Link className="panel home-route-card" to={to} key={to}>
            <span className="home-route-icon"><Icon size={20} /></span>
            <span className="home-route-copy">
              <strong>{label}</strong>
              <small>{description}</small>
            </span>
            <ArrowRight className="home-route-arrow" size={17} />
          </Link>
        ))}
      </section>
    </div>
  );
}
