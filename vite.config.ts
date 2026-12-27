import tailwindcss from "@tailwindcss/vite"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [tailwindcss()],
  // `bun run dev` serves the UI only; point /api and /auth at the deployed Worker.
  server: { proxy: { "/api": "https://vault.madsnylund.no", "/auth": "https://vault.madsnylund.no" } }
})
