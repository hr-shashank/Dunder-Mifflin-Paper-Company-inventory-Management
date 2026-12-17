import { Navigate, Route, Routes } from "react-router-dom";
import { useAuth } from "./context/AuthContext";
import Shell from "./components/Shell";
import LoginPage from "./pages/LoginPage";
import DashboardPage from "./pages/DashboardPage";
import ShipmentsPage from "./pages/ShipmentsPage";
import ShipmentDetailPage from "./pages/ShipmentDetailPage";
import MapPage from "./pages/MapPage";
import AlertsPage from "./pages/AlertsPage";
import SimulationPage from "./pages/SimulationPage";
import DirectoryPage from "./pages/DirectoryPage";

function RequireAuth({ children }) {
  const { isAuthenticated } = useAuth();
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

function RequireOperations({ children }) {
  const { user } = useAuth();
  return ["ADMIN", "LOGISTICS_MANAGER"].includes(user?.role)
    ? children
    : <Navigate to="/" replace />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route element={<RequireAuth><Shell /></RequireAuth>}>
        <Route index element={<DashboardPage />} />
        <Route path="shipments" element={<ShipmentsPage />} />
        <Route path="shipments/:id" element={<ShipmentDetailPage />} />
        <Route path="map" element={<MapPage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route path="suppliers" element={<DirectoryPage kind="suppliers" />} />
        <Route path="warehouses" element={<DirectoryPage kind="warehouses" />} />
        <Route path="simulation" element={<RequireOperations><SimulationPage /></RequireOperations>} />
        <Route path="*" element={<div className="page"><div className="empty-state">This page isn’t available.</div></div>} />
      </Route>
    </Routes>
  );
}
