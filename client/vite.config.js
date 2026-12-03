import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";

// In development, requests to /api, /uploads and /socket.io are forwarded to the Express server,
// so the React app and the API behave as if they were on the same origin.
// API_PORT lets a second copy run against a different backend (default 5000).
const api = `http://localhost:${process.env.API_PORT || 5000}`;

export default defineConfig({
    plugins: [
        // Babel compiles our JSX (<Button />) into plain JavaScript (jsx(Button, {...})) that browsers can run.
        // "automatic" means we don't have to import React in every file.
        babel({ presets: [["@babel/preset-react", { runtime: "automatic", development: process.env.NODE_ENV !== "production" }]] }),
        react(),
        tailwindcss()
    ],
    server: {
        port: 5173,
        strictPort: true,
        proxy: {
            "/api": api,
            "/uploads": api,
            // Socket.io (real-time chat, notifications, live updates) uses WebSockets.
            "/socket.io": { target: api, ws: true }
        }
    }
});
