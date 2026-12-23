#!/usr/bin/env node
import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "..", "public");
const PORT = Number(process.env.PORT || 4173);
const CSP =
  "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
};

const SECURITY_HEADERS = {
  "Content-Security-Policy": CSP,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Strict-Transport-Security": "max-age=15552000",
};

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split("?")[0]);
  const cleaned = normalize(decoded).replace(/^(\.\.[/\\])+/, "");
  return join(ROOT, cleaned);
}

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", `http://127.0.0.1:${PORT}`);
    if (url.pathname === "/api/models.json") {
      const body = await readFile(join(ROOT, "data", "models.json"));
      send(
        res,
        200,
        {
          "content-type": "application/json; charset=utf-8",
          "cache-control": "public, max-age=300, s-maxage=600",
        },
        body,
      );
      return;
    }

    let filePath = safePath(url.pathname === "/" ? "/index.html" : url.pathname);
    const info = await stat(filePath).catch(() => null);
    if (info?.isDirectory()) filePath = join(filePath, "index.html");
    const body = await readFile(filePath);
    send(res, 200, { "content-type": TYPES[extname(filePath)] || "application/octet-stream" }, body);
  } catch {
    send(res, 404, { "content-type": "text/plain; charset=utf-8" }, "Not found");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`preview http://127.0.0.1:${PORT}`);
});
