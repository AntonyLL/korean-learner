import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    {
      // 开发时 React 需要内联脚本，Vite 热更新需要本地 WebSocket。
      name: "production-csp",
      apply: "build",
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: {
              "http-equiv": "Content-Security-Policy",
              content:
                "default-src 'self'; connect-src https://api.anthropic.com; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; base-uri 'none'; form-action 'none'",
            },
            injectTo: "head-prepend",
          },
        ];
      },
    },
    {
      name: "offline-shell",
      apply: "build",
      async writeBundle({ dir }) {
        // 从实际输出目录收集文件，包含 Vite 从 public 直接复制的图标和清单。
        const { fs } = this;
        const files: string[] = [];
        async function collect(prefix: string) {
          for (const entry of await fs.readdir(`${dir}/${prefix}`, { withFileTypes: true })) {
            const path = prefix + entry.name;
            if (entry.isDirectory()) await collect(path + "/");
            else if (entry.isFile() && path !== "sw.js") files.push(path);
          }
        }
        await collect("");
        files.sort();

        const parts: BlobPart[] = [];
        const digests: Record<string, string> = {};
        for (const path of files) {
          const bytes = new Uint8Array(await fs.readFile(`${dir}/${path}`));
          parts.push(JSON.stringify([path, bytes.length]), bytes);
          const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
          digests[path] = "sha256-" + btoa(String.fromCharCode(...digest));
        }
        const hash = await crypto.subtle.digest("SHA-256", await new Blob(parts).arrayBuffer());
        const version = Array.from(new Uint8Array(hash), byte => byte.toString(16).padStart(2, "0")).join("");
        const worker = await fs.readFile(`${this.environment.config.root}/src/sw.js`, { encoding: "utf8" });
        await fs.writeFile(`${dir}/sw.js`,
          `const FILES = ${JSON.stringify(files)};\nconst VERSION = "${version}";\nconst DIGESTS = ${JSON.stringify(digests)};\n${worker}`);
      },
    },
  ],
  test: {
    environment: "jsdom",
    include: ["src/**/*.test.{ts,tsx}"],
    passWithNoTests: true,
  },
});
