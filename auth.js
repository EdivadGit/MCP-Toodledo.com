import http from "http";
import { execSync } from "child_process";
import fs from "fs";
import readline from "readline";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const envFile = path.join(__dirname, ".env");
if (fs.existsSync(envFile)) {
  const lines = fs.readFileSync(envFile, "utf8").split("\n");
  for (const line of lines) {
    const [key, ...rest] = line.split("=");
    if (key && rest.length) process.env[key.trim()] = rest.join("=").trim();
  }
}

const CLIENT_ID = process.env.TOODLEDO_CLIENT_ID;
const CLIENT_SECRET = process.env.TOODLEDO_CLIENT_SECRET;
const REDIRECT_URI = process.env.TOODLEDO_REDIRECT_URI || "http://localhost:3000/callback";
const TOKEN_FILE = path.join(__dirname, ".tokens.json");

if (!CLIENT_ID || !CLIENT_SECRET) {
  console.error("❌ setup TOODLEDO_CLIENT_ID and TOODLEDO_CLIENT_SECRET in .env file");
  process.exit(1);
}

const authUrl =
  `https://api.toodledo.com/3/account/authorize.php` +
  `?response_type=code` +
  `&client_id=${CLIENT_ID}` +
  `&state=mcp_auth` +
  `&scope=basic%20tasks%20notes%20folders`;

console.log("\n🔑 Toodledo MCP — Authentication OAuth2\n");
console.log("Open this in your browser:");
console.log("\n  " + authUrl + "\n");

// Prova ad aprire automaticamente il browser
try {
  if (process.platform === "darwin") execSync(`open "${authUrl}"`);
  else if (process.platform === "win32") execSync(`start "${authUrl}"`);
  else execSync(`xdg-open "${authUrl}"`);
} catch (_) {}

// Avvia un server locale per catturare il callback OAuth
const [, redirectPath] = REDIRECT_URI.split("localhost:3000");
const port = 3000;

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  if (url.pathname !== (redirectPath || "/callback")) {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  const code = url.searchParams.get("code");
  if (!code) {
    res.writeHead(400);
    res.end("No authorization code received.");
    return;
  }

  try {
    const credentials = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
    const tokenRes = await fetch("https://api.toodledo.com/3/account/token.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${credentials}`,
      },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        code,
        vers: "1",
        device: "mcp-server",
      }),
    });

    const tokens = await tokenRes.json();
    if (tokens.error) throw new Error(tokens.error);

    const saved = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + tokens.expires_in,
    };
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(saved, null, 2));

    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end("<h2>✅ Authentication successful! Tou can close this page.</h2>");
    console.log("\n✅ Token saved in .tokens.json");
    console.log("🚀 Your MCP server is ready. Setup Claude Desktop as explained in README.\n");
    server.close();
  } catch (err) {
    res.writeHead(500);
    res.end(`Errore: ${err.message}`);
    console.error("❌ Error during the exchange of token:", err.message);
    server.close();
  }
});

server.listen(port, () => {
  console.log(`Waiting for OAuth callback on http://localhost:${port}/callback ...`);
});

// Fallback: inserimento manuale del codice
server.on("error", async () => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question("Paste the authorization code from the redirect URL: ", async (code) => {
    rl.close();
    const credentials = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
    const tokenRes = await fetch("https://api.toodledo.com/3/account/token.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Authorization: `Basic ${credentials}`,
      },
      body: new URLSearchParams({ grant_type: "authorization_code", code }),
    });
    const tokens = await tokenRes.json();
    const saved = {
      access_token: tokens.access_token,
      refresh_token: tokens.refresh_token,
      expires_at: Math.floor(Date.now() / 1000) + tokens.expires_in,
    };
    fs.writeFileSync(TOKEN_FILE, JSON.stringify(saved, null, 2));
    console.log("✅ Token saved!");
  });
});
