import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  // Tauri 环境变量前缀，避免与其它 env 冲突
  envPrefix: ["VITE_", "TAURI_"],
  server: {
    port: 5173,
    strictPort: true,
  },
  build: {
    // Tauri 内嵌 WebView 的兼容目标
    target: "chrome105",
    outDir: "dist",
    minify: "esbuild",
    sourcemap: false,
  },
});
