const state = {
  data: null,
  size: "all",
  hostedOnly: false,
  query: "",
  sortKey: "rank",
  sortDir: "asc",
  openId: null,
};

const TIER_LABELS = {
  aa: "Artificial Analysis Intelligence Index",
  eci: "Epoch Capabilities Index — no AA score yet",
  unbenchmarked: "Unbenchmarked — no published aggregate score yet",
};

const els = {
  updated: document.getElementById("updated"),
  status: document.getElementById("status"),
  rows: document.getElementById("rows"),
  cards: document.getElementById("cards"),
  search: document.getElementById("search"),
  hosted: document.getElementById("hosted-only"),
  mobileSort: document.getElementById("mobile-sort"),
};

function formatUpdated(iso, newCount) {
  if (!iso) return "Updated —";
  const d = new Date(iso);
  const stamp = d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  return newCount > 0 ? `Updated ${stamp} · +${newCount} new` : `Updated ${stamp}`;
}

function formatParams(paramsB, activeParamsB) {
  if (paramsB == null) return "—";
  const total = paramsB >= 1000 ? `${Number((paramsB / 1000).toFixed(2))}T` : `${trimNum(paramsB)}B`;
  if (activeParamsB && activeParamsB < paramsB) return `${total} (${trimNum(activeParamsB)}B)`;
  return total;
}

function trimNum(n) {
  return String(Number(n.toFixed(n >= 100 ? 0 : 1))).replace(/\.0$/, "");
}

function formatContext(n) {
  if (!n) return "—";
  if (n >= 1000000) return `${trimNum(n / 1000000)}M`;
  if (n >= 1000) return `${Math.round(n / 1000)}k`;
  return String(n);
}

function formatPrice(n) {
  if (n == null) return "—";
  return `$${n.toFixed(2)}`;
}

function formatCount(n) {
  if (n == null) return "—";
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1).replace(/\.0$/, "")}k`;
  return String(n);
}

function specsText(model) {
  return `${formatParams(model.paramsB, model.activeParamsB)} · ${formatContext(model.contextLength)}`;
}

function rankValue(model) {
  return model.rank == null ? 1_000_000 : model.rank;
}

function priceSortValue(model) {
  if (model.bestMeteredApi?.blendedPerM != null) return model.bestMeteredApi.blendedPerM;
  if (model.hasFlatSub) return 1_000_000;
  return 2_000_000;
}

function visibleModels() {
  const q = state.query.trim().toLowerCase();
  let rows = (state.data?.models || []).filter((model) => {
    if (state.size !== "all" && model.sizeBucket !== state.size) return false;
    if (state.hostedOnly && !(model.providers && model.providers.length)) return false;
    if (!q) return true;
    const hay = [
      model.name,
      model.family,
      model.id,
      model.benchmark?.matchedBaseModel,
      ...(model.providers || []).map((p) => `${p.provider} ${p.modelId}`),
    ]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const dir = state.sortDir === "desc" ? -1 : 1;
  rows = [...rows].sort((a, b) => {
    let cmp = 0;
    if (state.sortKey === "rank" || state.sortKey === "benchmark") cmp = rankValue(a) - rankValue(b);
    else if (state.sortKey === "price") cmp = priceSortValue(a) - priceSortValue(b);
    else if (state.sortKey === "likes") cmp = (a.hfTop?.likes || 0) - (b.hfTop?.likes || 0);
    if (cmp === 0) cmp = rankValue(a) - rankValue(b);
    return cmp * dir;
  });
  return rows;
}

function safeHttpsUrl(value) {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("https://")) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:") return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function makeEl(tag, options = {}, children = []) {
  const node = document.createElement(tag);
  if (options.className) node.className = options.className;
  if (options.text != null) node.textContent = String(options.text);
  if (options.title != null) node.title = String(options.title);
  if (options.colSpan != null) node.colSpan = options.colSpan;
  if (options.type) node.type = options.type;
  if (options.dataset) {
    for (const [key, value] of Object.entries(options.dataset)) {
      node.dataset[key] = String(value);
    }
  }
  for (const child of children) {
    if (child) node.appendChild(child);
  }
  return node;
}

function externalLink(href, text, className) {
  const safe = safeHttpsUrl(href);
  if (!safe) return makeEl("span", { className: className || "muted", text });
  const link = makeEl("a", { className, text });
  link.href = safe;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  link.addEventListener("click", (event) => {
    event.stopPropagation();
  });
  return link;
}

function cheapestOffer(model) {
  if (model.bestMeteredApi) return { kind: "metered", offer: model.bestMeteredApi };
  const flat = (model.providers || []).find((p) => p.pricingType === "flat_sub");
  if (flat) return { kind: "flat", offer: flat };
  return { kind: "weights", offer: null };
}

function appendBestApi(parent, model) {
  const cheapest = cheapestOffer(model);
  const extra = Math.max(0, (model.providers?.length || 0) - 1);
  if (cheapest.kind === "metered") {
    parent.appendChild(
      makeEl("span", {
        className: "price-main",
        text: `${formatPrice(cheapest.offer.inputPerM)} / ${formatPrice(cheapest.offer.outputPerM)}`,
      }),
    );
    parent.appendChild(externalLink(cheapest.offer.url, `${cheapest.offer.provider || "API"} ↗`, "buy-link"));
    if (extra) parent.appendChild(makeEl("span", { className: "chip", text: `+${extra}` }));
    return;
  }
  if (cheapest.kind === "flat") {
    parent.appendChild(makeEl("span", { className: "price-main", text: "Flat sub" }));
    parent.appendChild(externalLink(cheapest.offer.url, `${cheapest.offer.provider || "Featherless"} ↗`, "buy-link"));
    if (extra) parent.appendChild(makeEl("span", { className: "chip", text: `+${extra}` }));
    return;
  }
  parent.appendChild(makeEl("span", { className: "muted", text: "Weights only" }));
}

function appendWeights(parent, model) {
  if (!model.hfTop) {
    parent.appendChild(makeEl("span", { className: "muted", text: "—" }));
    return;
  }
  parent.appendChild(externalLink(model.hfTop.url, "HF ↗", "hf-link"));
  parent.appendChild(
    makeEl("span", {
      className: "weights-meta",
      text: `${formatCount(model.hfTop.likes)} likes`,
    }),
  );
}

function benchmarkBadge(model) {
  const bench = model.benchmark || {};
  const matched = bench.matchedBaseModel ? `Matched base model: ${bench.matchedBaseModel}` : "No matched base-model score";
  if (bench.tier === "aa" && bench.aaScore != null) {
    return makeEl("span", { className: "bench-badge bench-aa", text: `AA ${bench.aaScore}`, title: matched });
  }
  if (bench.tier === "eci" && bench.eciScore != null) {
    return makeEl("span", {
      className: "bench-badge bench-eci",
      text: `ECI ${Number(bench.eciScore).toFixed(1)}`,
      title: matched,
    });
  }
  return makeEl("span", { className: "bench-badge muted", text: "—", title: matched });
}

function rankLabel(model) {
  return model.rank == null ? "—" : String(model.rank);
}

function modelNameBlock(model) {
  const wrap = makeEl("div", { className: "model-block" });
  const name = makeEl("div", { className: "model-name" });
  name.appendChild(document.createTextNode(model.name || model.id || ""));
  if (model.isNew) name.appendChild(makeEl("span", { className: "new-pill", text: "New" }));
  wrap.appendChild(name);
  wrap.appendChild(makeEl("p", { className: "specs-line", text: specsText(model) }));
  return wrap;
}

function benchmarkDetails(model) {
  const bench = model.benchmark || {};
  const bits = [];
  if (bench.matchedBaseModel) bits.push(`Matched base model: ${bench.matchedBaseModel}`);
  if (bench.aaScore != null) bits.push(`AA Intelligence Index ${bench.aaScore}`);
  if (bench.eciScore != null) bits.push(`ECI ${Number(bench.eciScore).toFixed(1)}`);
  if (!bits.length) bits.push("No published aggregate benchmark for this base model.");
  return bits.join(" · ");
}

function drawerNode(model) {
  const wrap = makeEl("div", { className: "drawer-stack" });
  wrap.appendChild(makeEl("p", { className: "bench-detail", text: benchmarkDetails(model) }));

  const grid = makeEl("div", { className: "drawer-grid" });

  const providersCol = makeEl("div");
  providersCol.appendChild(makeEl("h3", { text: "Hosted providers" }));
  const providers = model.providers || [];
  if (!providers.length) {
    providersCol.appendChild(makeEl("p", { className: "muted", text: "No hosted API indexed." }));
  } else {
    const list = makeEl("ul", { className: "provider-list" });
    for (const provider of providers) {
      const price =
        provider.pricingType === "flat_sub"
          ? "Flat sub"
          : `${formatPrice(provider.inputPerM)} / ${formatPrice(provider.outputPerM)}`;
      const details = makeEl("span");
      details.appendChild(makeEl("span", { className: "provider-price", text: price }));
      details.appendChild(makeEl("span", { className: "muted", text: ` · ${formatContext(provider.contextLength)}` }));
      details.appendChild(document.createElement("br"));
      details.appendChild(
        makeEl("span", {
          className: "model-id",
          text: provider.modelId || "",
          title: provider.modelId || "",
        }),
      );
      const copy = makeEl("button", {
        className: "copy-btn",
        type: "button",
        text: "Copy",
        dataset: { copy: provider.modelId || "" },
      });
      list.appendChild(
        makeEl("li", {}, [
          externalLink(provider.url, `${provider.provider || "Provider"} ↗`, "buy-link"),
          details,
          copy,
        ]),
      );
    }
    providersCol.appendChild(list);
  }

  const variantsCol = makeEl("div");
  variantsCol.appendChild(makeEl("h3", { text: "Hugging Face variants" }));
  const variants = model.hfVariants || [];
  if (!variants.length) {
    variantsCol.appendChild(makeEl("p", { className: "muted", text: "No Hugging Face weights indexed." }));
  } else {
    const list = makeEl("ul", { className: "variant-list" });
    for (const variant of variants) {
      list.appendChild(
        makeEl("li", {}, [
          externalLink(variant.url, variant.id || "", "hf-link"),
          makeEl("span", {
            className: "weights-meta",
            text: `${formatCount(variant.likes)} likes · ${formatCount(variant.downloads)} dl`,
          }),
        ]),
      );
    }
    variantsCol.appendChild(list);
  }

  grid.appendChild(providersCol);
  grid.appendChild(variantsCol);
  wrap.appendChild(grid);
  return wrap;
}

function showTierDividers() {
  return (state.sortKey === "rank" || state.sortKey === "benchmark") && state.sortDir === "asc";
}

function tierDividerRow(tier) {
  const row = makeEl("tr", { className: "tier-row" });
  const cell = makeEl("td", { colSpan: 5, className: "tier-label", text: TIER_LABELS[tier] || tier });
  row.appendChild(cell);
  return row;
}

function renderTable(models) {
  const fragment = document.createDocumentFragment();
  let lastTier = null;
  const dividers = showTierDividers();
  for (const model of models) {
    const tier = model.benchmark?.tier || "unbenchmarked";
    if (dividers && tier !== lastTier) {
      fragment.appendChild(tierDividerRow(tier));
      lastTier = tier;
    }
    const open = state.openId === model.id;
    const row = makeEl("tr", {
      className: open ? "model-row is-open" : "model-row",
      dataset: { id: model.id || "" },
    });
    row.appendChild(makeEl("td", { className: "rank", text: rankLabel(model) }));
    const modelCell = makeEl("td");
    modelCell.appendChild(modelNameBlock(model));
    row.appendChild(modelCell);
    const benchCell = makeEl("td", { className: "benchmark" });
    benchCell.appendChild(benchmarkBadge(model));
    row.appendChild(benchCell);
    const priceCell = makeEl("td", { className: "price" });
    appendBestApi(priceCell, model);
    row.appendChild(priceCell);
    const weightsCell = makeEl("td", { className: "weights" });
    appendWeights(weightsCell, model);
    row.appendChild(weightsCell);
    fragment.appendChild(row);

    if (open) {
      const drawer = makeEl("tr", { className: "drawer", dataset: { drawer: model.id || "" } });
      const cell = makeEl("td", { colSpan: 5 });
      cell.appendChild(drawerNode(model));
      drawer.appendChild(cell);
      fragment.appendChild(drawer);
    }
  }
  els.rows.replaceChildren(fragment);
}

function renderCards(models) {
  els.cards.hidden = false;
  const fragment = document.createDocumentFragment();
  let lastTier = null;
  const dividers = showTierDividers();
  for (const model of models) {
    const tier = model.benchmark?.tier || "unbenchmarked";
    if (dividers && tier !== lastTier) {
      fragment.appendChild(makeEl("p", { className: "tier-label card-tier", text: TIER_LABELS[tier] || tier }));
      lastTier = tier;
    }
    const open = state.openId === model.id;
    const card = makeEl("article", { className: "card", dataset: { id: model.id || "" } });
    const top = makeEl("div", { className: "card-top" });
    const title = makeEl("div");
    title.appendChild(makeEl("span", { className: "rank", text: rankLabel(model) }));
    title.appendChild(document.createTextNode(" "));
    title.appendChild(makeEl("span", { className: "model-name", text: model.name || model.id || "" }));
    if (model.isNew) title.appendChild(makeEl("span", { className: "new-pill", text: "New" }));
    top.appendChild(title);
    top.appendChild(benchmarkBadge(model));
    card.appendChild(top);

    const sub = makeEl("div", { className: "card-sub" });
    sub.appendChild(makeEl("span", { className: "specs", text: specsText(model) }));
    const price = makeEl("span", { className: "price" });
    appendBestApi(price, model);
    sub.appendChild(price);
    card.appendChild(sub);

    if (open) card.appendChild(drawerNode(model));
    fragment.appendChild(card);
  }
  els.cards.replaceChildren(fragment);
}

function renderSortButtons() {
  document.querySelectorAll(".sort-btn").forEach((btn) => {
    const active = btn.dataset.sort === state.sortKey;
    btn.classList.toggle("is-active", active);
    const dir = btn.querySelector(".dir");
    dir.textContent = active ? (state.sortDir === "asc" ? "↑" : "↓") : "";
  });
  const mobileValue = `${state.sortKey}:${state.sortDir}`;
  const allowed = [...els.mobileSort.options].some((opt) => opt.value === mobileValue);
  els.mobileSort.value = allowed ? mobileValue : "rank:asc";
}

function render() {
  if (!state.data) return;
  const models = visibleModels();
  els.status.textContent = `${models.length} model${models.length === 1 ? "" : "s"}`;
  renderSortButtons();
  renderTable(models);
  renderCards(models);
}

async function copyText(text, button) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    document.body.appendChild(area);
    area.select();
    document.execCommand("copy");
    area.remove();
  }
  const prev = button.textContent;
  button.textContent = "Copied";
  button.classList.add("is-copied");
  setTimeout(() => {
    button.textContent = prev;
    button.classList.remove("is-copied");
  }, 1200);
}

function toggleOpen(id) {
  state.openId = state.openId === id ? null : id;
  render();
}

document.querySelectorAll("[data-size]").forEach((btn) => {
  btn.addEventListener("click", () => {
    state.size = btn.dataset.size;
    document.querySelectorAll("[data-size]").forEach((el) => el.classList.toggle("is-active", el === btn));
    render();
  });
});

els.hosted.addEventListener("click", () => {
  state.hostedOnly = !state.hostedOnly;
  els.hosted.setAttribute("aria-pressed", String(state.hostedOnly));
  render();
});

els.search.addEventListener("input", () => {
  state.query = els.search.value;
  render();
});

els.mobileSort.addEventListener("change", () => {
  const [key, dir] = els.mobileSort.value.split(":");
  state.sortKey = key;
  state.sortDir = dir;
  render();
});

document.querySelector(".catalog thead").addEventListener("click", (event) => {
  const btn = event.target.closest(".sort-btn");
  if (!btn) return;
  const key = btn.dataset.sort;
  if (state.sortKey === key) state.sortDir = state.sortDir === "asc" ? "desc" : "asc";
  else {
    state.sortKey = key;
    state.sortDir = btn.dataset.dir || "asc";
  }
  render();
});

document.body.addEventListener("click", (event) => {
  const copy = event.target.closest("[data-copy]");
  if (copy) {
    event.preventDefault();
    event.stopPropagation();
    copyText(copy.dataset.copy, copy);
    return;
  }
  if (event.target.closest("a")) return;
  const row = event.target.closest("[data-id]");
  if (row) toggleOpen(row.dataset.id);
});

async function loadCatalog() {
  const urls = ["/api/models.json", "/data/models.json"];
  let lastError = null;
  for (const url of urls) {
    try {
      const res = await fetch(url, { cache: "no-store" });
      if (!res.ok) throw new Error(`${url} ${res.status}`);
      return await res.json();
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("catalog unavailable");
}

loadCatalog()
  .then((data) => {
    state.data = data;
    els.updated.textContent = formatUpdated(data.updatedAt, data.newCount || 0);
    render();
  })
  .catch((err) => {
    els.status.textContent = `Could not load catalog: ${err.message}`;
  });
