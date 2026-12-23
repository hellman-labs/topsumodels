const state = {
  data: null,
  size: "all",
  hostedOnly: false,
  query: "",
  sortKey: "rank",
  sortDir: "asc",
  openId: null,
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
    const hay = [model.name, model.family, model.note, model.id, ...(model.providers || []).map((p) => `${p.provider} ${p.modelId}`)]
      .join(" ")
      .toLowerCase();
    return hay.includes(q);
  });

  const dir = state.sortDir === "desc" ? -1 : 1;
  rows = [...rows].sort((a, b) => {
    let cmp = 0;
    if (state.sortKey === "rank") cmp = a.rank - b.rank;
    else if (state.sortKey === "params") cmp = (a.paramsB || 0) - (b.paramsB || 0);
    else if (state.sortKey === "price") cmp = priceSortValue(a) - priceSortValue(b);
    else if (state.sortKey === "likes") cmp = (a.hfTop?.likes || 0) - (b.hfTop?.likes || 0);
    if (cmp === 0) cmp = a.rank - b.rank;
    return cmp * dir;
  });
  return rows;
}

function bestApiHtml(model) {
  if (model.bestMeteredApi) {
    const extra = Math.max(0, (model.providers?.length || 0) - 1);
    return `<span class="price-main">${formatPrice(model.bestMeteredApi.inputPerM)} / ${formatPrice(model.bestMeteredApi.outputPerM)}</span>
      <span class="chip">${escapeHtml(model.bestMeteredApi.provider)}</span>
      ${extra ? `<span class="chip">+${extra}</span>` : ""}`;
  }
  if (model.hasFlatSub) return `<span class="chip">Flat sub</span>`;
  return `<span class="muted">Weights only</span>`;
}

function weightsHtml(model) {
  if (!model.hfTop) return `<span class="muted">—</span>`;
  return `<a class="hf-link" href="${escapeHtml(model.hfTop.url)}" target="_blank" rel="noopener noreferrer">HF ↗</a>
    <span class="weights-meta">${formatCount(model.hfTop.likes)} likes · ${formatCount(model.hfTop.downloads)} dl</span>`;
}

function drawerHtml(model) {
  const providers = (model.providers || [])
    .map((p) => {
      const price =
        p.pricingType === "flat_sub"
          ? "Flat sub"
          : `${formatPrice(p.inputPerM)} / ${formatPrice(p.outputPerM)}`;
      return `<li>
        <span>${escapeHtml(p.provider)}</span>
        <span>
          <span class="provider-price">${price}</span>
          <span class="muted"> · ${formatContext(p.contextLength)}</span><br>
          <span class="model-id" title="${escapeHtml(p.modelId)}">${escapeHtml(p.modelId)}</span>
        </span>
        <button type="button" class="copy-btn" data-copy="${escapeHtml(p.modelId)}">Copy</button>
      </li>`;
    })
    .join("");

  const variants = (model.hfVariants || [])
    .map(
      (v) => `<li>
        <a class="hf-link" href="${escapeHtml(v.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(v.id)}</a>
        <span class="weights-meta">${formatCount(v.likes)} likes · ${formatCount(v.downloads)} dl</span>
      </li>`,
    )
    .join("");

  return `<div class="drawer-grid">
    <div>
      <h3>Hosted providers</h3>
      ${providers ? `<ul class="provider-list">${providers}</ul>` : `<p class="muted">No hosted API indexed.</p>`}
    </div>
    <div>
      <h3>Hugging Face variants</h3>
      ${variants ? `<ul class="variant-list">${variants}</ul>` : `<p class="muted">No Hugging Face weights indexed.</p>`}
    </div>
  </div>`;
}

function renderTable(models) {
  els.rows.innerHTML = models
    .map((model) => {
      const open = state.openId === model.id;
      return `<tr class="model-row${open ? " is-open" : ""}" data-id="${escapeHtml(model.id)}">
        <td class="rank">${model.rank}</td>
        <td>
          <div class="model-name">${escapeHtml(model.name)}${model.isNew ? `<span class="new-pill">New</span>` : ""}</div>
          <p class="note">${escapeHtml(model.note || "")}</p>
        </td>
        <td class="specs">${specsText(model)}</td>
        <td class="price">${bestApiHtml(model)}</td>
        <td class="weights">${weightsHtml(model)}</td>
      </tr>
      ${open ? `<tr class="drawer" data-drawer="${escapeHtml(model.id)}"><td colspan="5">${drawerHtml(model)}</td></tr>` : ""}`;
    })
    .join("");
}

function renderCards(models) {
  els.cards.hidden = false;
  els.cards.innerHTML = models
    .map((model) => {
      const open = state.openId === model.id;
      return `<article class="card" data-id="${escapeHtml(model.id)}">
        <div class="card-top">
          <div><span class="rank">${model.rank}</span> <span class="model-name">${escapeHtml(model.name)}</span>${model.isNew ? `<span class="new-pill">New</span>` : ""}</div>
        </div>
        <div class="card-sub">
          <span class="specs">${specsText(model)}</span>
          <span class="price">${bestApiHtml(model)}</span>
        </div>
        ${open ? drawerHtml(model) : ""}
      </article>`;
    })
    .join("");
}

function renderSortButtons() {
  document.querySelectorAll(".sort-btn").forEach((btn) => {
    const active = btn.dataset.sort === state.sortKey;
    btn.classList.toggle("is-active", active);
    const dir = btn.querySelector(".dir");
    dir.textContent = active ? (state.sortDir === "asc" ? "↑" : "↓") : "";
  });
  els.mobileSort.value = `${state.sortKey}:${state.sortDir}`;
}

function render() {
  if (!state.data) return;
  const models = visibleModels();
  els.status.textContent = `${models.length} model${models.length === 1 ? "" : "s"}`;
  renderSortButtons();
  renderTable(models);
  renderCards(models);
}

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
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
