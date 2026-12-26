import { defineConfig } from "vite";
import css from "@tailwindcss/vite";
import { reactRouter } from "@react-router/dev/vite";
import { reactRouterHonoServer } from "react-router-hono-server/dev";

const server = reactRouterHonoServer({ serverEntryPoint: "./server/index.ts" });

export default defineConfig({
  resolve: { tsconfigPaths: true },
  plugins: [css(), server, reactRouter()],
});
