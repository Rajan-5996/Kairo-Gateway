import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./index.css";
import { blockBrowserFeatures } from "@/lib/no-browser";

// Development keeps reload and the inspector.
if (import.meta.env.PROD) blockBrowserFeatures();

ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
