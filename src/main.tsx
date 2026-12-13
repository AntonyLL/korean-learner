import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";

if (import.meta.env.PROD) {
  navigator.serviceWorker?.register("./sw.js", { updateViaCache: "none" })
    .catch(error => console.warn("无法注册离线服务", error));
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
