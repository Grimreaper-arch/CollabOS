// Imported first in server.js so .env is loaded before any other module reads process.env.
import dotenv from "dotenv";

dotenv.config({ quiet: true });

// On Render the site's public address is provided for us, so CLIENT_URL (used for email links,
// Google sign-in redirects and allowed origins) doesn't need to be typed in by hand.
if (!process.env.CLIENT_URL && process.env.RENDER_EXTERNAL_URL) process.env.CLIENT_URL = process.env.RENDER_EXTERNAL_URL;

// Websites allowed to call this server from the browser: the main site (CLIENT_URL, which is also
// used in email links), any extra ones in EXTRA_ORIGINS (comma separated), and this server's own
// address. When the website is on Vercel and the server on Render, CLIENT_URL is the Vercel address.
export const allowedOrigins = () => [
    process.env.CLIENT_URL || "http://localhost:5173",
    ...(process.env.EXTRA_ORIGINS || "").split(","),
    process.env.RENDER_EXTERNAL_URL || ""
].map((o) => o.trim().replace(/\/$/, "")).filter(Boolean);
