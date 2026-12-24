import { defineConfig } from "vite";
import { fileURLToPath } from "node:url";

// Tauri が開発時に使うホスト（モバイル開発時のみ設定される）
const host = process.env.TAURI_DEV_HOST;

// 新しい書き方を読めるように直した文法（src/lang/〇〇/parser.ts）を、もとの @lezer/〇〇 の代わりに使う。
// こうすると、@codemirror/lang-〇〇（HTML の中の <script> なども）が、みな直した文法で読む
const GRAMMARS = ["go", "java", "python", "cpp", "php", "javascript", "css"];
const grammarAlias = GRAMMARS.map((name) => ({
  find: new RegExp(`^@lezer/${name}$`),
  replacement: fileURLToPath(new URL(`./src/lang/${name}/parser.ts`, import.meta.url)),
}));

export default defineConfig({
  clearScreen: false,
  resolve: { alias: grammarAlias },
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? { protocol: "ws", host, port: 1421 } : undefined,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  envPrefix: ["VITE_", "TAURI_ENV_*"],
  build: {
    target: "es2021",
    sourcemap: !!process.env.TAURI_ENV_DEBUG,
    minify: process.env.TAURI_ENV_DEBUG ? false : "esbuild",
  },
});
