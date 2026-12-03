// One-time setup: lets CollabOS send email from your Gmail account through the Gmail API.
//   npm run gmail-auth      (or double-click "Connect Gmail.bat")
//
// It opens Google's consent page, you approve "Send email on your behalf" for the account in
// EMAIL_FROM, and the long-lived permission (a refresh token) is written to backend/.env as
// GMAIL_REFRESH_TOKEN. Copy that value to your host's settings (e.g. Render) to send from there.
//
// It reuses your existing Google sign-in setup (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET) and its
// redirect address (GOOGLE_REDIRECT_URI), so nothing new has to be registered in Google Cloud.
// CollabOS must be stopped while this runs, because it listens on that same address.
import "../src/config/env.js";
import http from "node:http";
import crypto from "node:crypto";
import fs from "node:fs";
import { exec } from "node:child_process";
import { fileURLToPath } from "node:url";

const ENV_FILE = fileURLToPath(new URL("../.env", import.meta.url));
const { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: clientSecret } = process.env;
const sender = (process.env.EMAIL_FROM || process.env.EMAIL_USER || "").trim();
const redirect = new URL(process.env.GOOGLE_REDIRECT_URI || `${process.env.CLIENT_URL || "http://localhost:5173"}/api/google/callback`);

function fail(message) {
    console.error(`\n  ${message}\n`);
    process.exit(1);
}

if (!clientId || !clientSecret) fail("GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET must be set in backend/.env first.");
if (!sender) fail("Set EMAIL_FROM in backend/.env to the Gmail address emails should come from.");
if (!["localhost", "127.0.0.1"].includes(redirect.hostname)) fail(`GOOGLE_REDIRECT_URI (${redirect}) must point at this computer (localhost) for this setup.`);

// Saves or replaces one setting in backend/.env.
function saveSetting(key, value) {
    const text = fs.existsSync(ENV_FILE) ? fs.readFileSync(ENV_FILE, "utf8") : "";
    const line = `${key}=${value}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    fs.writeFileSync(ENV_FILE, pattern.test(text) ? text.replace(pattern, line) : `${text.replace(/\s*$/, "")}\n${line}\n`);
}

const state = crypto.randomBytes(16).toString("hex");
const authUrl = `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect.toString(),
    response_type: "code",
    scope: "openid email https://www.googleapis.com/auth/gmail.send",
    access_type: "offline",
    prompt: "consent",
    login_hint: sender,
    state
})}`;

const page = (title, text) => `<!doctype html><meta charset="utf-8"><title>${title}</title>
<body style="font-family:system-ui,Segoe UI,sans-serif;background:#080c0e;color:#e9eeed;display:grid;place-items:center;min-height:100vh;margin:0">
<div style="max-width:440px;padding:32px;border:1px solid #1f2a2d;border-radius:14px;background:#0f1618"><h2 style="margin:0 0 8px">${title}</h2><p style="color:#98a7a8;line-height:1.5;margin:0">${text}</p></div>`;

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, redirect);
    if (url.pathname !== redirect.pathname) return res.writeHead(404).end();
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });

    try {
        if (url.searchParams.get("state") !== state) throw new Error("This sign-in link is out of date. Run the setup again.");
        if (url.searchParams.get("error")) throw new Error(`Google said: ${url.searchParams.get("error")}`);

        const response = await fetch("https://oauth2.googleapis.com/token", {
            method: "POST",
            headers: { "Content-Type": "application/x-www-form-urlencoded" },
            body: new URLSearchParams({ code: url.searchParams.get("code"), client_id: clientId, client_secret: clientSecret, redirect_uri: redirect.toString(), grant_type: "authorization_code" })
        });
        const tokens = await response.json();
        if (!response.ok) throw new Error(tokens.error_description || tokens.error || `Google answered ${response.status}`);
        if (!tokens.refresh_token) throw new Error("Google didn't return a long-lived permission. Remove CollabOS at myaccount.google.com/permissions and run this again.");
        if (!String(tokens.scope || "").includes("gmail.send")) throw new Error('The "Send email on your behalf" box wasn\'t ticked. Run this again and tick it.');

        // Which account was approved (from Google's signed ID token).
        const account = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString()).email;
        if (account.toLowerCase() !== sender.toLowerCase()) {
            throw new Error(`You approved ${account}, but EMAIL_FROM is ${sender}. Gmail only sends from the account that approved it. Run again and pick ${sender}, or change EMAIL_FROM.`);
        }

        saveSetting("GMAIL_REFRESH_TOKEN", tokens.refresh_token);
        res.end(page("Gmail connected", `CollabOS can now send email as <b>${account}</b>. You can close this tab and go back to the setup window.`));
        console.log(`\n  Connected: CollabOS will send email as ${account}.`);
        console.log("  Saved GMAIL_REFRESH_TOKEN in backend/.env.\n");

        // Prove it works: one email to yourself.
        const { sendMail } = await import("../src/services/mailer.js");
        const ok = await sendMail({ to: account, subject: "CollabOS can send email now", heading: "Gmail connected", body: "<p>This test email was sent by CollabOS through the Gmail API. Verification codes, invitations and receipts will arrive the same way.</p>", text: "CollabOS can now send email through the Gmail API." });
        console.log(ok ? `  Test email sent to ${account}. Check your inbox.\n` : "  The test email could not be sent; see the error above.\n");
    } catch (error) {
        res.end(page("Couldn't connect Gmail", error.message));
        console.error(`\n  ${error.message}\n`);
        process.exitCode = 1;
    } finally {
        server.close();
    }
});

server.on("error", (error) => {
    if (error.code === "EADDRINUSE") fail(`Port ${redirect.port} is in use. Stop CollabOS first (Stop CollabOS.bat), then run this again.`);
    fail(error.message);
});

server.listen(Number(redirect.port) || 80, () => {
    console.log(`\n  Opening Google in your browser. Sign in as ${sender} and allow "Send email on your behalf".`);
    console.log(`  If nothing opens, copy this link into your browser:\n\n  ${authUrl}\n`);
    const opener = process.platform === "win32" ? `start "" "${authUrl}"` : process.platform === "darwin" ? `open "${authUrl}"` : `xdg-open "${authUrl}"`;
    exec(opener);
});

// Give up after 10 minutes so the window doesn't wait forever.
setTimeout(() => fail("Timed out waiting for Google. Run the setup again."), 10 * 60 * 1000).unref();
