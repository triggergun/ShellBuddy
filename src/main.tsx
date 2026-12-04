import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import "./styles/global.css";

// 不使用 StrictMode：避免开发模式下 useEffect 双触发导致 PTY 会话重复创建
ReactDOM.createRoot(document.getElementById("root") as HTMLElement).render(
  <App />
);
