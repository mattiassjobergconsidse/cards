import "./index.css";

import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { getLanguage } from "./i18n";
import { initPwa } from "./pwa/pwa";
import { initSettings } from "./settings/settings";

document.documentElement.lang = getLanguage();
initSettings();
initPwa();

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root element");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
