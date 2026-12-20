import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  define: {
    "process.env.NODE_ENV": '"production"',
    "process.env": "{}",
    "process": '{"env":{"NODE_ENV":"production"}}'
  },
  build: {
    outDir: "assets",
    emptyOutDir: false,
    lib: {
      entry: "src/blog.jsx",
      name: "BrightPathBlog",
      formats: ["iife"],
      fileName: () => "blog-react.js"
    }
  }
});
