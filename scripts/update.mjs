#!/usr/bin/env node
/**
 * Daily topsumodels indexer.
 * Fetches public model catalogs, groups abliterated variants, ranks them,
 * and writes data/models.json plus public/data/models.json.
 */

import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const DATA_PATH = join(ROOT, "data", "models.json");
const PUBLIC_DATA_PATH = join(ROOT, "public", "data", "models.json");

const HF_EXPAND = [
  "expand[]=safetensors",
  "expand[]=baseModels",
  "expand[]=trendingScore",
  "expand[]=downloads",
  "expand[]=likes",
  "expand[]=createdAt",
  "expand[]=lastModified",
  "expand[]=gguf",
  "expand[]=pipeline_tag",
  "expand[]=tags",
].join("&");

const HF_AUTHORS = ["huihui-ai", "SC117", "orcarouter", "Refuseless"];
const NEW_MS = 72 * 60 * 60 * 1000;
const UA = "topsumodels/1.0 (+https://topsumodels.treewidth.cc)";

const TEXT_PIPELINES = new Set([
  "text-generation",
  "image-text-to-text",
  "text2text-generation",
  "conversational",
  "feature-extraction",
  "",
]);

const FAMILY_RULES = [
  { re: /kimi[-_.\s]?k?3\.1[-_.\s]?pro/i, id: "kimi-k3.1-pro", name: "Kimi K3.1 Pro", family: "Kimi" },
  { re: /kimi[-_.\s]?k?3\.1/i, id: "kimi-k3.1", name: "Kimi K3.1", family: "Kimi" },
  { re: /kimi[-_.\s]?k?3(?:\.0)?(?![\d.])/i, id: "kimi-k3", name: "Kimi K3", family: "Kimi" },
  { re: /kimi[-_.\s]?k?2\.7/i, id: "kimi-k2.7", name: "Kimi K2.7", family: "Kimi" },
  { re: /glm[-_.\s]?5\.4/i, id: "glm-5.4", name: "GLM-5.4", family: "GLM" },
  { re: /glm[-_.\s]?5\.3[-_.\s]?flash/i, id: "glm-5.3-flash", name: "GLM-5.3 Flash", family: "GLM" },
  { re: /glm[-_.\s]?5\.3/i, id: "glm-5.3", name: "GLM-5.3", family: "GLM" },
  { re: /glm[-_.\s]?5\.2[-_.\s]?flash/i, id: "glm-5.2-flash", name: "GLM-5.2 Flash", family: "GLM" },
  { re: /glm[-_.\s]?5\.2/i, id: "glm-5.2", name: "GLM-5.2", family: "GLM" },
  { re: /glm[-_.\s]?5\.1/i, id: "glm-5.1", name: "GLM-5.1", family: "GLM" },
  { re: /glm[-_.\s]?4\.7[-_.\s]?flash/i, id: "glm-4.7-flash", name: "GLM-4.7 Flash", family: "GLM" },
  { re: /deepseek[-_.\s]?v4\.1[-_.\s]?flash[-_.\s]?1214/i, id: "deepseek-v4.1-flash-1214", name: "DeepSeek V4.1 Flash 1214", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?v4\.1[-_.\s]?flash[-_.\s]?1017/i, id: "deepseek-v4.1-flash-1017", name: "DeepSeek V4.1 Flash 1017", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?v4\.1[-_.\s]?flash[-_.\s]?0910/i, id: "deepseek-v4.1-flash-0910", name: "DeepSeek V4.1 Flash 0910", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?v4\.1[-_.\s]?flash/i, id: "deepseek-v4.1-flash", name: "DeepSeek V4.1 Flash", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?v4[-_.\s]?flash[-_.\s]?0731/i, id: "deepseek-v4-flash-0731", name: "DeepSeek V4 Flash 0731", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?v4[-_.\s]?pro/i, id: "deepseek-v4-pro", name: "DeepSeek V4 Pro", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?v4[-_.\s]?flash/i, id: "deepseek-v4-flash", name: "DeepSeek V4 Flash", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?r1[-_.\s]?distill[-_.\s]?qwen[-_.\s]?32b/i, id: "deepseek-r1-distill-qwen-32b", name: "DeepSeek R1 Distill Qwen 32B", family: "DeepSeek" },
  { re: /deepseek[-_.\s]?r1[-_.\s]?distill[-_.\s]?qwen[-_.\s]?14b/i, id: "deepseek-r1-distill-qwen-14b", name: "DeepSeek R1 Distill Qwen 14B", family: "DeepSeek" },
  { re: /qwen[-_.\s]?4[-_.\s]?35b[-_.\s]?a3b/i, id: "qwen4-35b-a3b", name: "Qwen4 35B-A3B", family: "Qwen" },
  { re: /qwen[-_.\s]?4[-_.\s]?max/i, id: "qwen4-max", name: "Qwen4 Max", family: "Qwen" },
  { re: /qwen[-_.\s]?4(?![\d.])/i, id: "qwen4-35b-a3b", name: "Qwen4 35B-A3B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.8[-_.\s]?flash[-_.\s]?next/i, id: "qwen3.8-flash-next", name: "Qwen3.8 Flash Next", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.8[-_.\s]?27b/i, id: "qwen3.8-27b", name: "Qwen3.8 27B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.8[-_.\s]?max/i, id: "qwen3.8-max", name: "Qwen3.8 Max", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.6[-_.\s]?35b[-_.\s]?a3b/i, id: "qwen3.6-35b-a3b", name: "Qwen3.6 35B-A3B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.6[-_.\s]?27b/i, id: "qwen3.6-27b", name: "Qwen3.6 27B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.5[-_.\s]?35b[-_.\s]?a3b/i, id: "qwen3.5-35b-a3b", name: "Qwen3.5 35B-A3B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.5[-_.\s]?27b/i, id: "qwen3.5-27b", name: "Qwen3.5 27B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.5[-_.\s]?9b/i, id: "qwen3.5-9b", name: "Qwen3.5 9B", family: "Qwen" },
  { re: /qwen[-_.\s]?3\.5[-_.\s]?4b/i, id: "qwen3.5-4b", name: "Qwen3.5 4B", family: "Qwen" },
  { re: /deepseek[-_.\s]?v4[-_.\s]?pro[-_.\s]?qwen/i, id: "deepseek-v4-pro-qwen-distill", name: "DeepSeek V4 Pro Qwen Distill", family: "DeepSeek" },
  { re: /qwen[-_.\s]?3[-_.\s]?coder[-_.\s]?30b/i, id: "qwen3-coder-30b-a3b", name: "Qwen3 Coder 30B-A3B", family: "Qwen" },
  { re: /gemma[-_.\s]?4[-_.\s]?31b/i, id: "gemma-4-31b", name: "Gemma 4 31B", family: "Gemma" },
  { re: /gemma[-_.\s]?4[-_.\s]?26b[-_.\s]?a4b/i, id: "gemma-4-26b-a4b", name: "Gemma 4 26B-A4B", family: "Gemma" },
  { re: /gemma[-_.\s]?4[-_.\s]?12b/i, id: "gemma-4-12b", name: "Gemma 4 12B", family: "Gemma" },
  { re: /gemma[-_.\s]?4[-_.\s]?e4b/i, id: "gemma-4-e4b", name: "Gemma 4 E4B", family: "Gemma" },
  { re: /gemma[-_.\s]?3[-_.\s]?27b/i, id: "gemma-3-27b", name: "Gemma 3 27B", family: "Gemma" },
  { re: /muse[-_.\s]?glimmer[-_.\s]?1\.5[-_.\s]?30b/i, id: "muse-glimmer-1.5-30b", name: "Muse Glimmer 1.5 30B", family: "Muse" },
  { re: /inkling[-_.\s]?2[-_.\s]?mini/i, id: "inkling-2-mini", name: "Inkling 2 Mini", family: "Inkling" },
  { re: /gpt[-_.\s]?oss[-_.\s]?20b/i, id: "gpt-oss-20b", name: "GPT-OSS 20B", family: "GPT-OSS" },
  { re: /llama[-_.\s]?3\.1[-_.\s]?8b/i, id: "llama-3.1-8b", name: "Llama 3.1 8B", family: "Llama" },
  { re: /venice[-_.\s]?uncensored[-_.\s]?1[-_.\s]?2/i, id: "venice-uncensored-1.2", name: "Venice Uncensored 1.2", family: "Venice" },
  { re: /venice[-_.\s]?uncensored[-_.\s]?role[-_.\s]?play/i, id: "venice-uncensored-role-play", name: "Venice Role Play Uncensored", family: "Venice" },
  { re: /venice[-_.\s]?uncensored/i, id: "venice-uncensored", name: "Venice Uncensored", family: "Venice" },
  { re: /abliterated[-_.\s]?model[-_.\s]?large[-_.\s]?flash[-_.\s]?v2/i, id: "abliterated-large-flash-v2", name: "Abliterated Large Flash v2", family: "Abliteration" },
  { re: /abliterated[-_.\s]?model[-_.\s]?large[-_.\s]?flash/i, id: "abliterated-large-flash", name: "Abliterated Large Flash", family: "Abliteration" },
  { re: /abliterated[-_.\s]?model[-_.\s]?large[-_.\s]?v2/i, id: "abliterated-large-v2", name: "Abliterated Large V2", family: "Abliteration" },
  { re: /abliterated[-_.\s]?model[-_.\s]?large/i, id: "abliterated-large", name: "Abliterated Large", family: "Abliteration" },
  { re: /abliterated[-_.\s]?model(?![-_.\s]?large)/i, id: "abliterated-model", name: "Abliterated Model", family: "Abliteration" },
  { re: /qwen[-_.\s]?3[-_.\s]?6[-_.\s]?plus/i, id: "qwen3.6-plus", name: "Qwen 3.6 Plus Uncensored", family: "Qwen" },
  { re: /(?:^|[-_./\s])arlen[-_.\s]?1(?:$|[-_./\s])/i, id: "arlen-1", name: "Arlen 1", family: "Abliteration" },
  { re: /mistral[-_.\s]?large[-_.\s]?4/i, id: "mistral-large-4", name: "Mistral Large 4", family: "Mistral" },
  { re: /qwen[-_.\s]?3\.5[-_.\s]?122b/i, id: "qwen3.5-122b-a10b", name: "Qwen3.5 122B-A10B", family: "Qwen" },
  { re: /qwen[-_.\s]?3[-_.\s]?235b/i, id: "qwen3-235b-a22b", name: "Qwen3 235B-A22B", family: "Qwen" },
];

const OFFICIAL_BASES = {
  "kimi-k3.1-pro": "moonshotai/Kimi-K3.1-Pro",
  "kimi-k3.1": "moonshotai/Kimi-K3.1-Pro",
  "kimi-k3": "moonshotai/Kimi-K3",
  "glm-5.4": "zai-org/GLM-5.4",
  "glm-5.3": "zai-org/GLM-5.3",
  "glm-5.3-flash": "zai-org/GLM-5.3-Flash",
  "glm-5.2": "zai-org/GLM-5.2",
  "deepseek-v4.1-flash-1214": "deepseek-ai/DeepSeek-V4.1-Flash-1214",
  "deepseek-v4.1-flash-1017": "deepseek-ai/DeepSeek-V4.1-Flash-1017",
  "deepseek-v4.1-flash": "deepseek-ai/DeepSeek-V4.1-Flash",
  "qwen4-35b-a3b": "Qwen/Qwen4-35B-A3B",
  "qwen3.8-27b": "Qwen/Qwen3.8-27B",
  "qwen3.8-flash-next": "Qwen/Qwen3.8-Flash-Next",
  "gemma-4-31b": "google/gemma-4-31B-it",
  "gemma-4-26b-a4b": "google/gemma-4-26B-A4B-it",
  "muse-glimmer-1.5-30b": "meta-models/Muse-Glimmer-1.5-30B",
};

function log(...args) {
  console.error("[update]", ...args);
}

async function fetchJson(url, { timeoutMs = 20000, headers = {}, method = "GET", body } = {}) {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method,
      signal: ac.signal,
      headers: {
        Accept: "application/json",
        "User-Agent": UA,
        ...headers,
      },
      body,
    });
    if (!res.ok) {
      const snippet = (await res.text()).slice(0, 180);
      throw new Error(`HTTP ${res.status} ${url} ${snippet}`);
    }
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

async function isolate(name, fn) {
  const started = Date.now();
  try {
    const data = await fn();
    return { name, ok: true, ms: Date.now() - started, data, error: null };
  } catch (err) {
    const error = err?.name === "AbortError" ? `timeout ${name}` : String(err?.message || err);
    log(`${name} failed: ${error}`);
    return { name, ok: false, ms: Date.now() - started, data: null, error };
  }
}

function hfUrl(params) {
  const q = new URLSearchParams(params);
  return `https://huggingface.co/api/models?${q.toString()}&${HF_EXPAND}`;
}

async function fetchHuggingFace() {
  const queries = [
    { search: "abliterated", sort: "likes", limit: "60" },
    { search: "abliterated", sort: "downloads", limit: "60" },
    { search: "abliterated", sort: "trendingScore", limit: "60" },
    { search: "heretic", sort: "likes", limit: "40" },
    { search: "obliterated", sort: "likes", limit: "40" },
  ];
  for (const author of HF_AUTHORS) {
    queries.push({ author, sort: "likes", limit: "40" });
    queries.push({ author, sort: "lastModified", direction: "-1", limit: "40" });
  }

  const results = await Promise.all(
    queries.map((params, i) =>
      isolate(`hf:${params.search || params.author}:${params.sort}:${i}`, () => fetchJson(hfUrl(params), { timeoutMs: 25000 })),
    ),
  );

  const byId = new Map();
  let okCount = 0;
  const errors = [];
  for (const result of results) {
    if (!result.ok) {
      errors.push(result.error);
      continue;
    }
    okCount += 1;
    const rows = Array.isArray(result.data) ? result.data : [];
    for (const row of rows) {
      if (!row?.id) continue;
      const prev = byId.get(row.id);
      byId.set(row.id, prev ? mergeHf(prev, row) : row);
    }
  }
  if (okCount === 0) throw new Error(errors[0] || "all Hugging Face queries failed");
  return { models: [...byId.values()], queriesOk: okCount, queriesTotal: queries.length, errors };
}

function mergeHf(a, b) {
  return {
    ...a,
    ...b,
    likes: Math.max(a.likes || 0, b.likes || 0),
    downloads: Math.max(a.downloads || 0, b.downloads || 0),
    trendingScore: Math.max(a.trendingScore || 0, b.trendingScore || 0),
    safetensors: a.safetensors || b.safetensors,
    gguf: a.gguf || b.gguf,
    baseModels: a.baseModels || b.baseModels,
    createdAt: a.createdAt || b.createdAt,
    lastModified: laterIso(a.lastModified, b.lastModified),
    tags: a.tags || b.tags,
    pipeline_tag: a.pipeline_tag || b.pipeline_tag,
  };
}

function laterIso(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return Date.parse(a) >= Date.parse(b) ? a : b;
}

function matchesAny(text, re) {
  return re.test(String(text || ""));
}

function nanoFilter(model) {
  const blob = [model.id, model.name, model.description, model.category, model.owned_by].join(" ");
  return matchesAny(blob, /abliterat|obliterat|heretic|uncensor|unrestrict|dolphin|venice/i);
}

function veniceFilter(model) {
  if (model.type && model.type !== "text") return false;
  const blob = [model.id, model.model_spec?.name, model.model_spec?.description, ...(model.model_spec?.traits || [])].join(" ");
  return matchesAny(blob, /uncensor|abliterat|obliterat|unrestrict|heretic/i);
}

function chutesFilter(model) {
  const blob = [model.id, model.root, model.hugging_face_id, model.openrouter?.slug].join(" ");
  return matchesAny(blob, /uncensor|abliterat|heretic/i);
}

function redpillFilter(model) {
  if (model.uncensored === true) return true;
  const blob = [model.id, model.name, model.description, model.hugging_face_id].join(" ");
  return matchesAny(blob, /uncensor|abliterat|heretic/i);
}

function featherlessFilter(model) {
  return matchesAny(`${model.id} ${model.model_class || ""}`, /abliterat|obliterat|heretic/i);
}

function asNumber(value) {
  if (value == null || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function perMillionFromMaybeToken(value, { assumePerToken = false } = {}) {
  const n = asNumber(value);
  if (n == null || n < 0) return null;
  if (assumePerToken || (n > 0 && n < 0.001)) return roundPrice(n * 1_000_000);
  return roundPrice(n);
}

function roundPrice(n) {
  if (n == null) return null;
  return Math.round(n * 1e6) / 1e6;
}

function blended(inputPerM, outputPerM) {
  if (inputPerM == null || outputPerM == null) return null;
  return roundPrice((3 * inputPerM + outputPerM) / 4);
}

function unixToIso(value) {
  const n = asNumber(value);
  if (n == null) return null;
  const ms = n > 1e12 ? n : n * 1000;
  const d = new Date(ms);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

async function fetchNanoGpt() {
  const json = await fetchJson("https://nano-gpt.com/api/v1/models?detailed=true", { timeoutMs: 30000 });
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.filter(nanoFilter).map((m) => {
    const unit = String(m.pricing?.unit || "");
    const assumePerToken = unit.includes("token") && !unit.includes("million");
    const inputPerM = perMillionFromMaybeToken(m.pricing?.prompt, { assumePerToken });
    const outputPerM = perMillionFromMaybeToken(m.pricing?.completion, { assumePerToken });
    return {
      provider: "NanoGPT",
      modelId: String(m.id).replace(/:thinking$/i, ""),
      name: m.name || m.id,
      contextLength: asNumber(m.context_length),
      inputPerM,
      outputPerM,
      pricingType: "metered",
      createdAt: unixToIso(m.created),
      hfId: looksLikeHfId(m.id) ? m.id.replace(/:thinking$/i, "") : null,
    };
  }).filter((m) => m.inputPerM != null && m.outputPerM != null && (m.inputPerM > 0 || m.outputPerM > 0));
}

async function fetchVenice() {
  const json = await fetchJson("https://api.venice.ai/api/v1/models?type=all", { timeoutMs: 25000 });
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.filter(veniceFilter).map((m) => {
    const inputPerM = perMillionFromMaybeToken(m.model_spec?.pricing?.input?.usd);
    const outputPerM = perMillionFromMaybeToken(m.model_spec?.pricing?.output?.usd);
    return {
      provider: "Venice",
      modelId: m.id,
      name: m.model_spec?.name || m.id,
      contextLength: asNumber(m.context_length ?? m.model_spec?.availableContextTokens),
      inputPerM,
      outputPerM,
      pricingType: "metered",
      createdAt: unixToIso(m.created),
      hfId: null,
    };
  }).filter((m) => m.inputPerM != null && m.outputPerM != null && (m.inputPerM > 0 || m.outputPerM > 0));
}

async function fetchChutes() {
  const json = await fetchJson("https://llm.chutes.ai/v1/models", { timeoutMs: 20000 });
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.filter(chutesFilter).map((m) => {
    const inputPerM = perMillionFromMaybeToken(m.pricing?.prompt ?? m.price?.input?.usd);
    const outputPerM = perMillionFromMaybeToken(m.pricing?.completion ?? m.price?.output?.usd);
    return {
      provider: "Chutes",
      modelId: m.id,
      name: m.id,
      contextLength: asNumber(m.context_length ?? m.max_model_len),
      inputPerM,
      outputPerM,
      pricingType: "metered",
      createdAt: unixToIso(m.created),
      hfId: m.hugging_face_id || m.root || null,
    };
  }).filter((m) => m.inputPerM != null && m.outputPerM != null && (m.inputPerM > 0 || m.outputPerM > 0));
}

async function fetchRedpill() {
  const json = await fetchJson("https://api.redpill.ai/v1/models", { timeoutMs: 20000 });
  const rows = Array.isArray(json?.data) ? json.data : [];
  return rows.filter(redpillFilter).map((m) => {
    const inputPerM = perMillionFromMaybeToken(m.pricing?.prompt, { assumePerToken: true });
    const outputPerM = perMillionFromMaybeToken(m.pricing?.completion, { assumePerToken: true });
    return {
      provider: "RedPill",
      modelId: m.id,
      name: m.name || m.id,
      contextLength: asNumber(m.context_length),
      inputPerM,
      outputPerM,
      pricingType: "metered",
      createdAt: unixToIso(m.created),
      hfId: m.hugging_face_id || null,
    };
  }).filter((m) => m.inputPerM != null && m.outputPerM != null && (m.inputPerM > 0 || m.outputPerM > 0));
}

async function fetchFeatherless() {
  const urls = [
    "https://api.featherless.ai/v1/models?per_page=1000",
    "https://api.featherless.ai/v1/models?q=abliterated&per_page=1000",
    "https://api.featherless.ai/v1/models?q=obliterated&per_page=1000",
    "https://api.featherless.ai/v1/models?q=heretic&per_page=1000",
  ];
  const pages = await Promise.all(urls.map((url, i) => isolate(`featherless:${i}`, () => fetchJson(url, { timeoutMs: 30000 }))));
  const byId = new Map();
  let ok = 0;
  const errors = [];
  for (const page of pages) {
    if (!page.ok) {
      errors.push(page.error);
      continue;
    }
    ok += 1;
    const rows = Array.isArray(page.data?.data) ? page.data.data : [];
    for (const row of rows) {
      if (row?.id && featherlessFilter(row)) byId.set(row.id, row);
    }
  }
  if (ok === 0) throw new Error(errors[0] || "Featherless fetch failed");
  return [...byId.values()].map((m) => ({
    provider: "Featherless",
    modelId: m.id,
    name: m.id,
    contextLength: asNumber(m.context_length),
    inputPerM: null,
    outputPerM: null,
    pricingType: "flat_sub",
    createdAt: unixToIso(m.created),
    hfId: looksLikeHfId(m.id) ? m.id : null,
  }));
}

function looksLikeHfId(id) {
  return typeof id === "string" && /^[\w.-]+\/[\w.\-]+$/.test(id);
}

function hfRelevant(model) {
  const pipeline = model.pipeline_tag || "";
  if (/text-to-image|image-to-image|text-to-video|automatic-speech|image-to-video/.test(pipeline)) return false;
  if (/image-2|i2i|sdxl|text-to-video|z-image|comfyui/i.test(model.id || "")) return false;
  const author = String(model.id || "").split("/")[0];
  const blob = `${model.id} ${(model.tags || []).join(" ")}`;
  if (HF_AUTHORS.includes(author)) return true;
  return /abliterat|obliterat|heretic|uncensor|unrestrict/i.test(blob);
}

function hfIncomplete(model) {
  return model && model.id && model.likes == null && model.downloads == null && !model.safetensors && !model.baseModels;
}

async function hydrateIncompleteHf(models) {
  const incomplete = models.filter(hfIncomplete);
  if (!incomplete.length) return models;
  const fetched = await mapPool(incomplete, 6, async (model) => {
    const result = await isolate(`hf-full:${model.id}`, () =>
      fetchJson(`https://huggingface.co/api/models/${model.id}?${HF_EXPAND}`, { timeoutMs: 15000 }),
    );
    return result.ok ? result.data : model;
  });
  const byId = new Map(models.map((m) => [m.id, m]));
  incomplete.forEach((model, idx) => {
    const full = fetched[idx];
    if (full?.id) byId.set(model.id, mergeHf(model, full));
  });
  return [...byId.values()];
}

function toBillions(value, unit) {
  const n = Number(value);
  const u = String(unit || "B").toUpperCase();
  if (u === "T") return n * 1000;
  if (u === "M") return n / 1000;
  return n;
}

function parseParamsFromText(text) {
  if (!text) return { paramsB: null, activeParamsB: null };
  const s = String(text);
  const moe = s.match(/(\d+(?:\.\d+)?)\s*([TBM])\s*[-_ ]?A\s*(\d+(?:\.\d+)?)\s*B/i);
  if (moe) {
    return { paramsB: toBillions(moe[1], moe[2]), activeParamsB: Number(moe[3]) };
  }
  const matches = [...s.matchAll(/(\d+(?:\.\d+)?)\s*([TBM])\b/gi)];
  let best = null;
  for (const m of matches) {
    const paramsB = toBillions(m[1], m[2]);
    if (paramsB >= 0.4 && (best == null || paramsB > best)) best = paramsB;
  }
  return { paramsB: best, activeParamsB: null };
}

function paramsFromSafetensors(st) {
  const total = asNumber(st?.total);
  if (total == null || total <= 0) return null;
  return total / 1e9;
}

function plausibleGgufParamsB(ggufTotal, namedB) {
  const total = asNumber(ggufTotal);
  if (total == null || total <= 0) return null;
  const b = total / 1e9;
  if (b < 0.5) return null;
  if (namedB && b < namedB * 0.55) return null;
  return b;
}

function roundParams(n) {
  if (n == null || !Number.isFinite(n)) return null;
  if (n >= 100) return Math.round(n * 10) / 10;
  if (n >= 10) return Math.round(n * 10) / 10;
  return Math.round(n * 100) / 100;
}

function sizeBucket(paramsB) {
  if (paramsB == null) return "compact";
  if (paramsB >= 100) return "frontier";
  if (paramsB >= 20) return "mid";
  return "compact";
}

function stripNoise(text) {
  return String(text || "")
    .replace(/:thinking$/i, "")
    .replace(/[-_.\s]?(gguf|mlx|awq|gptq|exl2|exl3|nf4|nvfp4|mxfp4|fp8|bf16|iq\d[\w-]*|q\d[\w-]*|ud)$/gi, "")
    .replace(/\b(huihui|gguf|instruct)\b/gi, " ")
    .replace(/[_/]+/g, "-")
    .replace(/\s+/g, " ")
    .trim();
}

function canonicalFromTexts(texts) {
  const blob = texts.filter(Boolean).join(" | ");
  const arch = extractArchitecture(blob);
  if (arch) return arch;
  for (const rule of FAMILY_RULES) {
    if (rule.re.test(blob)) return { id: rule.id, name: rule.name, family: rule.family };
  }
  const primary = stripNoise((texts.find(Boolean) || "unknown").replace(/^[^/]+\//, ""));
  const cleaned = primary
    .replace(/^[^/]+\//, "")
    .replace(/[^a-zA-Z0-9.]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .toLowerCase()
    .slice(0, 80) || "unknown";
  const name = cleaned
    .split("-")
    .filter(Boolean)
    .map((part) => (/^\d/.test(part) || /[0-9]b$/i.test(part) ? part.toUpperCase().replace("B", "B") : part.charAt(0).toUpperCase() + part.slice(1)))
    .join(" ");
  const family = name.split(" ")[0] || "Other";
  return { id: cleaned, name: name || cleaned, family };
}

function extractArchitecture(text) {
  const s = String(text || "").toLowerCase().replace(/[_/\s]+/g, "-");
  const patterns = [
    [/qwen-?3\.8-?flash-?next/, "qwen3.8-flash-next", "Qwen3.8 Flash Next", "Qwen"],
    [/qwen-?3\.8-?27b/, "qwen3.8-27b", "Qwen3.8 27B", "Qwen"],
    [/qwen-?4-?35b-?a3b/, "qwen4-35b-a3b", "Qwen4 35B-A3B", "Qwen"],
    [/qwen-?3\.5-?122b/, "qwen3.5-122b-a10b", "Qwen3.5 122B-A10B", "Qwen"],
    [/qwen-?3\.5-?35b-?a3b/, "qwen3.5-35b-a3b", "Qwen3.5 35B-A3B", "Qwen"],
    [/qwen-?3\.5-?27b/, "qwen3.5-27b", "Qwen3.5 27B", "Qwen"],
    [/qwen-?3\.5-?9b/, "qwen3.5-9b", "Qwen3.5 9B", "Qwen"],
    [/qwen-?3\.5-?4b/, "qwen3.5-4b", "Qwen3.5 4B", "Qwen"],
    [/qwen-?3\.6-?35b-?a3b/, "qwen3.6-35b-a3b", "Qwen3.6 35B-A3B", "Qwen"],
    [/qwen-?3-?235b/, "qwen3-235b-a22b", "Qwen3 235B-A22B", "Qwen"],
    [/llama-?3\.1-?8b/, "llama-3.1-8b", "Llama 3.1 8B", "Llama"],
    [/llama-?3\.3-?70b/, "llama-3.3-70b", "Llama 3.3 70B", "Llama"],
    [/gemma-?4-?31b/, "gemma-4-31b", "Gemma 4 31B", "Gemma"],
    [/gemma-?4-?26b/, "gemma-4-26b-a4b", "Gemma 4 26B-A4B", "Gemma"],
    [/gemma-?4-?12b/, "gemma-4-12b", "Gemma 4 12B", "Gemma"],
    [/gemma-?3-?27b/, "gemma-3-27b", "Gemma 3 27B", "Gemma"],
    [/mistral-?large-?4/, "mistral-large-4", "Mistral Large 4", "Mistral"],
    [/mistral-?nemo[-.\w]*12b/, "mistral-nemo-12b", "Mistral Nemo 12B", "Mistral"],
  ];
  for (const [re, id, name, family] of patterns) {
    if (re.test(s)) return { id, name, family };
  }
  return null;
}

function baseModelIds(hf) {
  const ids = [];
  const models = hf?.baseModels?.models;
  if (Array.isArray(models)) {
    for (const m of models) if (m?.id) ids.push(m.id);
  }
  for (const tag of hf?.tags || []) {
    const m = String(tag).match(/^base_model:(?:(?:quantized|finetune|merge|adapter):)?(.+)$/);
    if (m) ids.push(m[1]);
  }
  return [...new Set(ids)];
}

async function mapPool(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
  return out;
}

async function hydrateOfficialBases(bases) {
  const ids = [...new Set(Object.values(OFFICIAL_BASES))].filter((id) => !bases.has(id));
  const fetched = await mapPool(ids, 6, async (id) => {
    const result = await isolate(`hf-official:${id}`, () =>
      fetchJson(`https://huggingface.co/api/models/${id}`, { timeoutMs: 15000 }),
    );
    return result.ok ? result.data : null;
  });
  ids.forEach((id, idx) => {
    if (fetched[idx]) bases.set(id, fetched[idx]);
  });
}

async function hydrateBaseModels(hfModels) {
  const needed = new Set();
  for (const model of hfModels) {
    const named = parseParamsFromText(`${model.id} ${baseModelIds(model).join(" ")}`);
    const st = paramsFromSafetensors(model.safetensors);
    if (st || named.paramsB) continue;
    for (const id of baseModelIds(model)) needed.add(id);
  }
  const ids = [...needed].slice(0, 80);
  const fetched = await mapPool(ids, 6, async (id) => {
    const result = await isolate(`hf-base:${id}`, () =>
      fetchJson(`https://huggingface.co/api/models/${encodeURIComponent(id).replace(/%2F/g, "/")}`, { timeoutMs: 15000 }),
    );
    return result.ok ? result.data : null;
  });
  const byId = new Map();
  ids.forEach((id, idx) => {
    if (fetched[idx]) byId.set(id, fetched[idx]);
  });
  return byId;
}

function resolveParams(hf, bases) {
  const texts = [hf.id, ...baseModelIds(hf)];
  const named = parseParamsFromText(texts.join(" "));
  let paramsB = paramsFromSafetensors(hf.safetensors);
  let activeParamsB = named.activeParamsB;
  if (paramsB && named.paramsB && paramsB < named.paramsB * 0.7) paramsB = named.paramsB;
  if (!paramsB) {
    for (const id of baseModelIds(hf)) {
      const base = bases.get(id);
      const fromBase = paramsFromSafetensors(base?.safetensors);
      if (fromBase) {
        paramsB = fromBase;
        break;
      }
      const parsed = parseParamsFromText(id);
      if (parsed.paramsB) {
        paramsB = parsed.paramsB;
        activeParamsB = activeParamsB || parsed.activeParamsB;
        break;
      }
    }
  }
  if (!paramsB) paramsB = named.paramsB;
  if (!paramsB) paramsB = plausibleGgufParamsB(hf.gguf?.total, named.paramsB);
  if (!paramsB) {
    const canon = canonicalFromTexts([hf.id, ...baseModelIds(hf)]);
    const official = OFFICIAL_BASES[canon.id];
    const base = official ? bases.get(official) : null;
    paramsB = paramsFromSafetensors(base?.safetensors);
  }
  if (!activeParamsB) activeParamsB = named.activeParamsB;
  return { paramsB: roundParams(paramsB), activeParamsB: roundParams(activeParamsB) };
}

function emptyGroup(canon) {
  return {
    id: canon.id,
    name: canon.name,
    family: canon.family,
    paramsB: null,
    activeParamsB: null,
    contextLength: null,
    firstSeenCandidates: [],
    hfVariants: [],
    providers: [],
    likes: 0,
    downloads: 0,
    trendingScore: 0,
    lastModified: null,
  };
}

function upsertGroup(groups, canon) {
  if (!groups.has(canon.id)) groups.set(canon.id, emptyGroup(canon));
  return groups.get(canon.id);
}

function preferParams(group, paramsB, activeParamsB) {
  if (paramsB && (!group.paramsB || paramsB > group.paramsB)) group.paramsB = paramsB;
  if (activeParamsB && !group.activeParamsB) group.activeParamsB = activeParamsB;
}

function addHf(groups, hf, bases) {
  const basesIds = baseModelIds(hf);
  const canon = canonicalFromTexts([hf.id, ...basesIds]);
  const group = upsertGroup(groups, canon);
  const { paramsB, activeParamsB } = resolveParams(hf, bases);
  preferParams(group, paramsB, activeParamsB);
  const ctx = asNumber(hf.gguf?.context_length);
  if (ctx && (!group.contextLength || ctx > group.contextLength)) group.contextLength = ctx;
  if (hf.createdAt) group.firstSeenCandidates.push(hf.createdAt);
  group.lastModified = laterIso(group.lastModified, hf.lastModified);
  group.likes += hf.likes || 0;
  group.downloads += hf.downloads || 0;
  group.trendingScore = Math.max(group.trendingScore, hf.trendingScore || 0);
  group.hfVariants.push({
    id: hf.id,
    likes: hf.likes || 0,
    downloads: hf.downloads || 0,
    trendingScore: hf.trendingScore || 0,
    createdAt: hf.createdAt || null,
    url: `https://huggingface.co/${hf.id}`,
  });
}

function addProvider(groups, offer, bases) {
  const canon = canonicalFromTexts([offer.hfId, offer.modelId, offer.name]);
  const group = upsertGroup(groups, canon);
  const named = parseParamsFromText(`${offer.modelId} ${offer.name} ${offer.hfId || ""}`);
  preferParams(group, named.paramsB, named.activeParamsB);
  if (!group.paramsB && OFFICIAL_BASES[group.id]) {
    const official = bases.get(OFFICIAL_BASES[group.id]);
    preferParams(group, roundParams(paramsFromSafetensors(official?.safetensors)), named.activeParamsB);
  }
  if (offer.contextLength && (!group.contextLength || offer.contextLength > group.contextLength)) {
    group.contextLength = offer.contextLength;
  }
  if (offer.createdAt) group.firstSeenCandidates.push(offer.createdAt);
  const key = `${offer.provider}::${offer.modelId}`;
  if (group.providers.some((p) => `${p.provider}::${p.modelId}` === key)) return;
  const entry = {
    provider: offer.provider,
    modelId: offer.modelId,
    pricingType: offer.pricingType,
    contextLength: offer.contextLength,
  };
  if (offer.pricingType === "flat_sub") {
    entry.inputPerM = null;
    entry.outputPerM = null;
    entry.blendedPerM = null;
  } else {
    entry.inputPerM = offer.inputPerM;
    entry.outputPerM = offer.outputPerM;
    entry.blendedPerM = blended(offer.inputPerM, offer.outputPerM);
  }
  group.providers.push(entry);
}

function capProviders(providers) {
  const sorted = sortProviders(providers);
  const metered = sorted.filter((p) => p.pricingType !== "flat_sub");
  const flat = sorted.filter((p) => p.pricingType === "flat_sub").slice(0, 6);
  return [...metered, ...flat];
}

function keepCatalogModel(model) {
  const likes = model.hfTop?.likes || 0;
  const metered = Boolean(model.bestMeteredApi);
  const known = FAMILY_RULES.some((rule) => rule.id === model.id) || Boolean(extractArchitecture(model.id + " " + model.name));
  if (/^(model|model-large|venice)$/i.test(model.id)) return false;
  if (/z-image|comfyui/i.test(model.id + model.name)) return false;
  if (metered) return true;
  if (known && (model.paramsB || likes >= 8 || model.hasFlatSub)) return true;
  if ((model.paramsB || 0) >= 70) return true;
  if (likes >= 40) return true;
  if (model.hasFlatSub && (model.paramsB || 0) >= 20 && likes >= 8) return true;
  return false;
}

function sortProviders(providers) {
  return [...providers].sort((a, b) => {
    const aFlat = a.pricingType === "flat_sub" ? 1 : 0;
    const bFlat = b.pricingType === "flat_sub" ? 1 : 0;
    if (aFlat !== bFlat) return aFlat - bFlat;
    const ab = a.blendedPerM ?? Number.POSITIVE_INFINITY;
    const bb = b.blendedPerM ?? Number.POSITIVE_INFINITY;
    if (ab !== bb) return ab - bb;
    return a.provider.localeCompare(b.provider);
  });
}

function bestMetered(providers) {
  const metered = providers.filter((p) => p.pricingType !== "flat_sub" && p.blendedPerM != null);
  if (!metered.length) return null;
  const best = sortProviders(metered)[0];
  return {
    provider: best.provider,
    modelId: best.modelId,
    inputPerM: best.inputPerM,
    outputPerM: best.outputPerM,
    blendedPerM: best.blendedPerM,
    contextLength: best.contextLength,
  };
}

function earliestIso(values) {
  const times = values.map((v) => Date.parse(v)).filter((n) => Number.isFinite(n));
  if (!times.length) return null;
  return new Date(Math.min(...times)).toISOString();
}

function autoNote(group) {
  const bits = [];
  if (group.paramsB && group.activeParamsB && group.activeParamsB < group.paramsB) {
    bits.push(`MoE ${formatParams(group.paramsB)} total / ${formatParams(group.activeParamsB)} active`);
  } else if (group.paramsB) {
    bits.push(`${formatParams(group.paramsB)} weights`);
  }
  const hosts = [...new Set(group.providers.map((p) => p.provider))];
  if (hosts.length) bits.push(`hosted on ${hosts.slice(0, 3).join(", ")}`);
  else bits.push("weights on Hugging Face");
  return bits.join("; ").slice(0, 90);
}

function formatParams(n) {
  if (n == null) return "?";
  if (n >= 1000) return `${(n / 1000).toFixed(n >= 10000 ? 1 : 2).replace(/\.0+$/, "").replace(/(\.\d)0$/, "$1")}T`;
  if (n >= 100) return `${Math.round(n)}B`;
  return `${Number(n.toFixed(1))}B`;
}

function recencyScore(iso, now) {
  const t = Date.parse(iso || "");
  if (!Number.isFinite(t)) return 0;
  const days = Math.max(0, (now - t) / 86400000);
  return Math.max(0, 1 - days / 180);
}

function capabilityScore(model, now) {
  const params = model.paramsB || 0;
  const active = model.activeParamsB || params;
  const hosted = model.providers.length ? 1 : 0;
  const likes = Math.log10(1 + (model.hfTop?.likes || 0));
  const downloads = Math.log10(1 + (model.hfTop?.downloads || 0));
  return (
    Math.log10(1 + params) * 1000 +
    Math.log10(1 + active) * 80 +
    hosted * 40 +
    recencyScore(model.lastModified || model.firstSeen, now) * 25 +
    likes * 12 +
    downloads * 4
  );
}

async function loadPrevious() {
  try {
    const raw = await readFile(DATA_PATH, "utf8");
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function previousFirstSeen(prev) {
  const map = new Map();
  for (const model of prev?.models || []) {
    if (model?.id && model.firstSeen) map.set(model.id, model.firstSeen);
  }
  return map;
}

async function curateWithOpenRouter(models) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { curatedBy: "deterministic", models };

  const payload = {
    model: "deepseek/deepseek-v4.1-flash-1214",
    temperature: 0.1,
    messages: [
      {
        role: "system",
        content:
          "You rank existing abliterated LLM records. Return JSON only: {\"models\":[{\"id\":\"...\",\"rank\":1,\"note\":\"...\"}]}. Use only given ids. Notes must be <=90 chars, technical, no hype. Do not invent models, prices, or providers.",
      },
      {
        role: "user",
        content: JSON.stringify(
          models.map((m) => ({
            id: m.id,
            name: m.name,
            family: m.family,
            paramsB: m.paramsB,
            activeParamsB: m.activeParamsB,
            contextLength: m.contextLength,
            hosted: m.providers.map((p) => p.provider),
            likes: m.hfTop?.likes || 0,
            downloads: m.hfTop?.downloads || 0,
          })),
        ),
      },
    ],
  };

  const result = await isolate("openrouter", () =>
    fetchJson("https://openrouter.ai/api/v1/chat/completions", {
      timeoutMs: 60000,
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    }),
  );
  if (!result.ok) {
    log("OpenRouter curation failed; using deterministic ranking");
    return { curatedBy: "deterministic", models };
  }

  try {
    const text = result.data?.choices?.[0]?.message?.content || "";
    const jsonText = text.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
    const parsed = JSON.parse(jsonText);
    const rows = Array.isArray(parsed?.models) ? parsed.models : Array.isArray(parsed) ? parsed : [];
    const byId = new Map(models.map((m) => [m.id, m]));
    const used = new Set();
    const ranked = [];
    for (const row of rows) {
      const current = byId.get(row?.id);
      if (!current || used.has(current.id)) continue;
      used.add(current.id);
      const note = typeof row.note === "string" ? row.note.trim().slice(0, 90) : current.note;
      ranked.push({ ...current, note: note || current.note });
    }
    for (const model of models) {
      if (!used.has(model.id)) ranked.push(model);
    }
    ranked.forEach((m, i) => {
      m.rank = i + 1;
    });
    return { curatedBy: "openrouter:deepseek/deepseek-v4.1-flash-1214", models: ranked };
  } catch (err) {
    log(`OpenRouter parse failed: ${err.message}`);
    return { curatedBy: "deterministic", models };
  }
}

function sourceSummary(result, count) {
  return {
    ok: result.ok,
    count: result.ok ? count : 0,
    ms: result.ms,
    error: result.error,
  };
}

async function main() {
  const now = Date.now();
  const prev = await loadPrevious();
  const prevSeen = previousFirstSeen(prev);

  const [hf, nano, venice, chutes, redpill, featherless] = await Promise.all([
    isolate("huggingface", fetchHuggingFace),
    isolate("nanogpt", fetchNanoGpt),
    isolate("venice", fetchVenice),
    isolate("chutes", fetchChutes),
    isolate("redpill", fetchRedpill),
    isolate("featherless", fetchFeatherless),
  ]);

  let hfModels = (hf.ok ? hf.data.models : []).filter(hfRelevant);
  if (hf.ok) hfModels = await hydrateIncompleteHf(hfModels);
  hfModels = hfModels.filter(hfRelevant);
  const bases = hf.ok ? await hydrateBaseModels(hfModels) : new Map();
  await hydrateOfficialBases(bases);

  const groups = new Map();
  for (const model of hfModels) addHf(groups, model, bases);
  for (const offer of nano.ok ? nano.data : []) addProvider(groups, offer, bases);
  for (const offer of venice.ok ? venice.data : []) addProvider(groups, offer, bases);
  for (const offer of chutes.ok ? chutes.data : []) addProvider(groups, offer, bases);
  for (const offer of redpill.ok ? redpill.data : []) addProvider(groups, offer, bases);
  for (const offer of featherless.ok ? featherless.data : []) addProvider(groups, offer, bases);

  for (const group of groups.values()) {
    if (!group.paramsB && OFFICIAL_BASES[group.id]) {
      const official = bases.get(OFFICIAL_BASES[group.id]);
      preferParams(group, roundParams(paramsFromSafetensors(official?.safetensors)), group.activeParamsB);
    }
  }

  let models = [...groups.values()]
    .filter((g) => g.hfVariants.length || g.providers.length)
    .map((g) => {
      g.hfVariants.sort((a, b) => b.likes - a.likes || b.downloads - a.downloads);
      const hfTop = g.hfVariants[0]
        ? {
            id: g.hfVariants[0].id,
            likes: g.hfVariants[0].likes,
            downloads: g.hfVariants[0].downloads,
            url: g.hfVariants[0].url,
          }
        : null;
      const providers = capProviders(g.providers);
      const discovered = earliestIso(g.firstSeenCandidates) || new Date(now).toISOString();
      const firstSeen = prevSeen.get(g.id) || discovered;
      const isNew = now - Date.parse(firstSeen) <= NEW_MS;
      return {
        rank: 0,
        id: g.id,
        name: g.name,
        family: g.family,
        note: "",
        paramsB: g.paramsB,
        activeParamsB: g.activeParamsB,
        contextLength: g.contextLength,
        sizeBucket: sizeBucket(g.paramsB),
        firstSeen,
        isNew,
        lastModified: g.lastModified,
        bestMeteredApi: bestMetered(providers),
        hasFlatSub: providers.some((p) => p.pricingType === "flat_sub"),
        providers,
        hfTop,
        hfVariants: g.hfVariants.slice(0, 8),
        _likes: g.likes,
        _downloads: g.downloads,
      };
    })
    .filter(keepCatalogModel);

  const scoredNow = Date.now();
  models.sort((a, b) => capabilityScore(b, scoredNow) - capabilityScore(a, scoredNow) || a.name.localeCompare(b.name));
  models.forEach((m, i) => {
    m.rank = i + 1;
    m.note = autoNote(m);
  });

  const curated = await curateWithOpenRouter(models);
  models = curated.models.map((m) => {
    const { lastModified, _likes, _downloads, ...rest } = m;
    return rest;
  });

  const out = {
    updatedAt: new Date().toISOString(),
    newCount: models.filter((m) => m.isNew).length,
    curatedBy: curated.curatedBy,
    sources: {
      huggingface: sourceSummary(hf, hfModels.length),
      nanogpt: sourceSummary(nano, nano.ok ? nano.data.length : 0),
      venice: sourceSummary(venice, venice.ok ? venice.data.length : 0),
      chutes: sourceSummary(chutes, chutes.ok ? chutes.data.length : 0),
      redpill: sourceSummary(redpill, redpill.ok ? redpill.data.length : 0),
      featherless: sourceSummary(featherless, featherless.ok ? featherless.data.length : 0),
    },
    models,
  };

  await mkdir(dirname(DATA_PATH), { recursive: true });
  await mkdir(dirname(PUBLIC_DATA_PATH), { recursive: true });
  const json = `${JSON.stringify(out, null, 2)}\n`;
  await writeFile(DATA_PATH, json);
  await writeFile(PUBLIC_DATA_PATH, json);

  const providerCount = new Set(models.flatMap((m) => m.providers.map((p) => p.provider))).size;
  const hosted = models.filter((m) => m.providers.length).length;
  log(
    `wrote ${models.length} models, ${hosted} hosted, ${providerCount} providers, new=${out.newCount}, curatedBy=${out.curatedBy}`,
  );
  for (const [name, src] of Object.entries(out.sources)) {
    log(`source ${name}: ok=${src.ok} count=${src.count} ms=${src.ms}${src.error ? ` error=${src.error}` : ""}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
