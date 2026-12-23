const UPSTREAM = "https://raw.githubusercontent.com/hellman-labs/topsumodels/main/data/models.json";
const API_CACHE_CONTROL = "public, max-age=300, s-maxage=600";
const CSP =
  "default-src 'self'; script-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

function applySecurityHeaders(headers) {
  headers.set("Content-Security-Policy", CSP);
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  headers.set("Strict-Transport-Security", "max-age=15552000");
  return headers;
}

function withSecurityHeaders(response) {
  const headers = applySecurityHeaders(new Headers(response.headers));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

function jsonResponse(body, init = {}) {
  const headers = applySecurityHeaders(new Headers(init.headers || {}));
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("access-control-allow-origin", "*");
  if (!headers.has("cache-control")) headers.set("cache-control", API_CACHE_CONTROL);
  return new Response(body, { status: init.status || 200, headers });
}

async function serveModels(env) {
  try {
    const upstream = await fetch(UPSTREAM, {
      method: "GET",
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (upstream.ok) {
      return jsonResponse(upstream.body, {
        status: 200,
        headers: {
          "cache-control": API_CACHE_CONTROL,
          "x-topsumodels-source": "upstream",
        },
      });
    }
  } catch {
    // Fall through to the bundled catalog.
  }

  const fallback = await env.ASSETS.fetch(new URL("/data/models.json", "https://topsumodels.invalid"));
  if (fallback.ok) {
    return jsonResponse(fallback.body, {
      status: 200,
      headers: {
        "cache-control": API_CACHE_CONTROL,
        "x-topsumodels-source": "bundled",
      },
    });
  }

  return jsonResponse(JSON.stringify({ error: "models.json unavailable" }), { status: 502 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/api/models.json") {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return jsonResponse(JSON.stringify({ error: "method not allowed" }), { status: 405 });
      }
      return serveModels(env);
    }
    return withSecurityHeaders(await env.ASSETS.fetch(request));
  },
};
