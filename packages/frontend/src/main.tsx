import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
// Imported from JS rather than linked in index.html so Vite rewrites the woff2
// url() with the configured `base`.
import "@fontsource-variable/inter";
import "@fontsource/libre-caslon-text/400.css";
import "./index.css";
import App from "./App.tsx";
import { installPressFeedback } from "./interaction/pressFeedback";

installPressFeedback();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
