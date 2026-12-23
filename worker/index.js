const UPSTREAM = "https://raw.githubusercontent.com/hellman-labs/topsumodels/main/data/models.json";

function jsonResponse(body, init = {}) {
  const headers = new Headers(init.headers || {});
  headers.set("content-type", "application/json; charset=utf-8");
  headers.set("access-control-allow-origin", "*");
  if (!headers.has("cache-control")) headers.set("cache-control", "public, max-age=600");
  return new Response(body, { ...init, headers });
}

async function serveModels(request, env) {
  try {
    const upstream = await fetch(UPSTREAM, {
      cf: { cacheTtl: 600, cacheEverything: true },
    });
    if (upstream.ok) {
      return jsonResponse(upstream.body, {
        status: 200,
        headers: { "x-topsumodels-source": "upstream" },
      });
    }
  } catch {
    // Fall through to the bundled catalog.
  }

  const fallbackUrl = new URL("/data/models.json", request.url);
  const fallback = await env.ASSETS.fetch(fallbackUrl);
  if (fallback.ok) {
    return jsonResponse(fallback.body, {
      status: 200,
      headers: {
        "cache-control": "public, max-age=60",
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
      return serveModels(request, env);
    }
    return env.ASSETS.fetch(request);
  },
};
