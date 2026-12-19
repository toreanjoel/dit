import { defineConfig } from "vite";

/**
 * The documents page build.
 *
 * In development, `/admin` requests are proxied to the home server so the page
 * runs on the same origin as the API and the session cookie just works
 * (docs/SETUP.md).
 */
export default defineConfig({
  server: {
    proxy: {
      "/admin": {
        target: "http://localhost:8787",
        changeOrigin: false,
      },
    },
  },
});