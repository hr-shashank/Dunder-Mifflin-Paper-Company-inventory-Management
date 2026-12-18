import React from "react";
import ReactDOM from "react-dom/client";
import { MotionConfig } from "framer-motion";
import { BrowserRouter } from "react-router-dom";
import "leaflet/dist/leaflet.css";
import "./styles/tokens.css";
import "./styles.css";
import "./styles/command-center.css";
import "./styles/recovery.css";
import App from "./App";
import { AuthProvider } from "./context/AuthContext";
import { LiveProvider } from "./context/LiveContext";

document.documentElement.dataset.theme = localStorage.getItem("dm-theme") === "light" ? "light" : "dark";

ReactDOM.createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <AuthProvider>
          <LiveProvider>
            <App />
          </LiveProvider>
        </AuthProvider>
      </BrowserRouter>
    </MotionConfig>
  </React.StrictMode>
);
