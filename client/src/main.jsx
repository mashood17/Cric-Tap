/**
 * main.jsx — CrickTap entry point
 *
 * StrictMode is OFF in production — it double-invokes effects in dev
 * which causes duplicate socket connections during development.
 * Remove the comment below to enable StrictMode in dev if needed.
 */

import { createRoot } from "react-dom/client";
import App from "./App.jsx";
import "./index.css";

createRoot(document.getElementById("root")).render(
  // <StrictMode>   ← intentionally off: double socket connections in dev
  <App />
  // </StrictMode>
);