(function () {
  "use strict";

  const api = globalThis.browser || globalThis.chrome;
  const P = globalThis.KitsuneColors;
  const $ = (id) => document.getElementById(id);

  const els = {
    palette: $("palette"),
    clear: $("clearColor"),
    current: $("currentColor"),

    tabColorBtn: $("tabColorBtn"),
    tabProxyBtn: $("tabProxyBtn"),
    proxyCount: $("proxyCount"),
    panelColor: $("panelColor"),
    panelProxies: $("panelProxies"),

    proxyList: $("proxyList"),
    proxiesEmpty: $("proxiesEmpty"),
    proxyForm: $("proxyForm"),
    proxyFormTitle: $("proxyFormTitle"),
    proxyName: $("proxyName"),
    proxyHost: $("proxyHost"),
    proxyPort: $("proxyPort"),
    proxySubmit: $("proxySubmit"),
    cancelEdit: $("cancelEdit"),
    error: $("error"),

    proxyBar: $("proxyBar"),
    proxyBarInfo: $("proxyBarInfo"),
    activeProxyName: $("activeProxyName"),
    activeProxyAddr: $("activeProxyAddr"),
    proxyEnabled: $("proxyEnabled"),

    versionLabel: $("versionLabel"),
    updateStatus: $("updateStatus"),
    updateBtn: $("updateBtn"),
    sessionNote: $("sessionNote"),
  };

  const state = {
    tabId: null,
    color: null,
    activeTab: "color",
    editingProxyId: null,
    updateInfo: null,
    settings: {
      proxyEnabled: false,
      proxies: [],
      activeProxyId: null,
    },
  };

  /* ---------- helpers ---------- */

  async function send(message) {
    const response = await api.runtime.sendMessage(message);
    if (response && response.error) throw new Error(response.error);
    return response;
  }

  function showError(message) {
    els.error.textContent = message;
    els.error.hidden = false;
  }

  function hideError() {
    els.error.hidden = true;
    els.error.textContent = "";
  }

  function makeProxyId() {
    if (globalThis.crypto && typeof globalThis.crypto.randomUUID === "function") {
      return globalThis.crypto.randomUUID();
    }
    return `proxy-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }

  function parseVersion(text) {
    const match = /^v?(\d+)\.(\d+)\.(\d+)/i.exec(String(text || "").trim());
    return match ? [Number(match[1]), Number(match[2]), Number(match[3])] : null;
  }

  function compareVersions(a, b) {
    for (let i = 0; i < 3; i++) {
      if (a[i] !== b[i]) return a[i] - b[i];
    }
    return 0;
  }

  function applyServerSettings(settings) {
    const proxies = [];
    if (settings && Array.isArray(settings.proxies)) {
      for (const proxy of settings.proxies) {
        if (!proxy || typeof proxy.id !== "string") continue;
        proxies.push({
          id: proxy.id,
          name: String(proxy.name),
          host: String(proxy.host),
          port: Number(proxy.port),
        });
      }
    }
    const activeProxyId =
      settings &&
      typeof settings.activeProxyId === "string" &&
      proxies.some((proxy) => proxy.id === settings.activeProxyId)
        ? settings.activeProxyId
        : null;

    state.settings = {
      proxyEnabled: Boolean(settings && settings.proxyEnabled) && activeProxyId !== null,
      proxies,
      activeProxyId,
    };

    if (state.editingProxyId && !proxies.some((proxy) => proxy.id === state.editingProxyId)) {
      resetProxyForm();
    }
  }

  /* ---------- rendering ---------- */

  function buildPalette() {
    const fragment = document.createDocumentFragment();
    for (const color of P.PALETTE) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "swatch";
      button.dataset.color = color.id;
      button.style.setProperty("--swatch", color.hex);
      button.title = `${color.label} - Burp highlight ${color.burp.toLowerCase()}`;
      button.setAttribute("aria-label", `${color.label} (Burp highlight: ${color.burp.toLowerCase()})`);
      button.setAttribute("aria-pressed", "false");
      fragment.appendChild(button);
    }
    els.palette.appendChild(fragment);
  }

  function renderColor() {
    const current = state.color ? P.get(state.color) : null;

    for (const button of els.palette.querySelectorAll(".swatch")) {
      const selected = button.dataset.color === state.color;
      button.classList.toggle("selected", selected);
      button.setAttribute("aria-pressed", selected ? "true" : "false");
    }

    els.current.textContent = current ? current.label : "No color";
    els.current.dataset.color = current ? current.id : "none";
    els.current.style.setProperty("--current", current ? current.hex : "transparent");
    els.clear.disabled = !current;
  }

  function renderProxyBar() {
    const active = P.getActiveProxy(state.settings);
    const enabled = Boolean(state.settings.proxyEnabled && active);

    els.proxyBar.classList.toggle("enabled", enabled);
    els.proxyBar.classList.toggle("empty", !active);
    els.proxyEnabled.checked = enabled;
    els.proxyEnabled.disabled = !active;

    if (active) {
      els.activeProxyName.textContent = active.name;
      els.activeProxyAddr.textContent = `${active.host}:${active.port}`;
      els.proxyBarInfo.title = `${active.name} (${active.host}:${active.port}) - ${
        enabled ? "active" : "off"
      }. Manage proxies`;
      els.proxyBarInfo.setAttribute(
        "aria-label",
        `Active proxy: ${active.name} at ${active.host}:${active.port}. Open proxies tab`
      );
    } else {
      els.activeProxyName.textContent = "No proxy selected";
      els.activeProxyAddr.textContent = "Add one in the Proxies tab";
      els.proxyBarInfo.title = "Add a proxy in the Proxies tab";
      els.proxyBarInfo.setAttribute("aria-label", "No proxy selected. Open proxies tab");
    }
  }

  function renderProxyList() {
    const proxies = state.settings.proxies;
    els.proxyCount.textContent = String(proxies.length);
    els.proxiesEmpty.hidden = proxies.length > 0;
    els.proxyList.replaceChildren();

    for (const proxy of proxies) {
      const active = proxy.id === state.settings.activeProxyId;

      const item = document.createElement("div");
      item.className = active ? "proxy-item active" : "proxy-item";
      item.setAttribute("role", "listitem");
      item.dataset.proxyId = proxy.id;

      const select = document.createElement("button");
      select.type = "button";
      select.className = "proxy-select";
      select.dataset.selectProxy = proxy.id;
      select.title = `Use ${proxy.name} (${proxy.host}:${proxy.port})`;
      select.setAttribute("aria-pressed", active ? "true" : "false");

      const meta = document.createElement("span");
      meta.className = "proxy-meta";
      const nameEl = document.createElement("span");
      nameEl.className = "proxy-item-name";
      nameEl.textContent = proxy.name;
      const addrEl = document.createElement("span");
      addrEl.className = "proxy-item-addr";
      addrEl.textContent = `${proxy.host}:${proxy.port}`;
      meta.append(nameEl, addrEl);
      select.append(meta);

      if (active) {
        const badge = document.createElement("span");
        badge.className = "proxy-active-badge";
        badge.textContent = "Active";
        select.append(badge);
      }

      const actions = document.createElement("div");
      actions.className = "proxy-actions";

      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = "icon-btn edit-btn";
      edit.dataset.editProxy = proxy.id;
      edit.textContent = "✎";
      edit.title = `Edit ${proxy.name}`;
      edit.setAttribute("aria-label", `Edit ${proxy.name}`);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "icon-btn remove-btn";
      remove.dataset.removeProxy = proxy.id;
      remove.textContent = "×";
      remove.title = `Delete ${proxy.name}`;
      remove.setAttribute("aria-label", `Delete ${proxy.name}`);

      actions.append(edit, remove);
      item.append(select, actions);
      els.proxyList.appendChild(item);
    }
  }

  function switchTab(tab) {
    const active = tab === "proxies" ? "proxies" : "color";
    state.activeTab = active;
    const colorActive = active === "color";

    els.tabColorBtn.classList.toggle("active", colorActive);
    els.tabColorBtn.setAttribute("aria-selected", colorActive ? "true" : "false");
    els.tabColorBtn.tabIndex = colorActive ? 0 : -1;

    els.tabProxyBtn.classList.toggle("active", !colorActive);
    els.tabProxyBtn.setAttribute("aria-selected", !colorActive ? "true" : "false");
    els.tabProxyBtn.tabIndex = colorActive ? -1 : 0;

    els.panelColor.hidden = !colorActive;
    els.panelProxies.hidden = colorActive;
  }

  function resetProxyForm() {
    state.editingProxyId = null;
    els.proxyForm.reset();
    els.proxyFormTitle.textContent = "Add proxy";
    els.proxySubmit.textContent = "Add proxy";
    els.cancelEdit.hidden = true;
    hideError();
  }

  /* ---------- actions ---------- */

  async function setColor(colorId) {
    if (state.tabId === null) return;
    hideError();
    try {
      const response = await send({ type: "set-color", tabId: state.tabId, colorId });
      state.color = response && response.color ? response.color : null;
      if (response && Number.isInteger(response.tabId) && response.tabId >= 0) {
        state.tabId = response.tabId;
      }
      renderColor();
    } catch (error) {
      showError(error.message || String(error));
    }
  }

  async function applySettings(partial) {
    hideError();
    try {
      const response = await send({ type: "set-settings", settings: partial });
      applyServerSettings(response && response.settings);
      renderProxyBar();
      renderProxyList();
      return true;
    } catch (error) {
      showError(error.message || String(error));
      renderProxyBar();
      renderProxyList();
      return false;
    }
  }

  async function selectProxy(proxyId) {
    if (!proxyId || proxyId === state.settings.activeProxyId) return;
    await applySettings({ activeProxyId: proxyId });
  }

  async function checkForUpdates() {
    if (state.updateInfo) {
      try {
        await api.tabs.create({ url: state.updateInfo.url });
      } catch (_) {
        /* ignore */
      }
      return;
    }

    els.updateBtn.disabled = true;
    els.updateStatus.classList.remove("available");
    els.updateStatus.textContent = "Checking...";

    const repoUrl = `https://github.com/${P.GITHUB_REPO}`;
    const fallbackUrl = `${repoUrl}/releases/latest`;

    try {
      const current = parseVersion(api.runtime.getManifest().version);
      if (!current) throw new Error("Invalid current version");

      const response = await fetch(
        `https://api.github.com/repos/${P.GITHUB_REPO}/releases/latest`,
        {
          headers: { Accept: "application/vnd.github+json" },
          cache: "no-store",
        }
      );
      if (response.status === 404) {
        els.updateStatus.textContent = "No releases published yet";
        els.updateBtn.textContent = "Check again";
        return;
      }
      if (!response.ok) throw new Error(`GitHub API returned ${response.status}`);

      const release = await response.json();
      const latestRaw = String((release && release.tag_name) || "").replace(/^v/i, "");
      const latest = parseVersion(latestRaw);
      if (!latest) throw new Error("Unexpected release tag");

      if (compareVersions(latest, current) > 0) {
        let url =
          typeof release.html_url === "string" && release.html_url.startsWith(`${repoUrl}/releases/`)
            ? release.html_url
            : fallbackUrl;

        const isFirefox = /firefox/i.test(navigator.userAgent);
        const want = isFirefox ? "kitsune-firefox-" : "kitsune-chrome-";
        const extension = isFirefox ? ".xpi" : ".zip";
        const asset = Array.isArray(release.assets)
          ? release.assets.find(
              (item) =>
                item &&
                typeof item.name === "string" &&
                item.name.startsWith(want) &&
                item.name.endsWith(extension) &&
                typeof item.browser_download_url === "string" &&
                item.browser_download_url.startsWith(`${repoUrl}/releases/download/`)
            )
          : null;
        if (asset) url = asset.browser_download_url;

        state.updateInfo = { version: latest, url };
        els.updateStatus.textContent = `v${latestRaw} available`;
        els.updateStatus.classList.add("available");
        els.updateBtn.textContent = `Download v${latestRaw}`;
        els.updateBtn.classList.add("has-update");
        els.updateBtn.title = "Open the latest release download";
      } else {
        els.updateStatus.textContent = "You are up to date";
        els.updateBtn.textContent = "Check again";
      }
    } catch (_) {
      els.updateStatus.textContent = "Update check failed";
      els.updateBtn.textContent = "Check again";
    } finally {
      els.updateBtn.disabled = false;
    }
  }

  async function removeProxy(proxyId) {
    const remaining = state.settings.proxies.filter((proxy) => proxy.id !== proxyId);
    const patch = { proxies: remaining };
    if (state.settings.activeProxyId === proxyId) {
      patch.activeProxyId = remaining.length > 0 ? remaining[0].id : null;
    }
    if (remaining.length === 0) patch.proxyEnabled = false;
    const ok = await applySettings(patch);
    if (ok && state.editingProxyId === proxyId) resetProxyForm();
  }

  function startEdit(proxyId) {
    const proxy = state.settings.proxies.find((item) => item.id === proxyId);
    if (!proxy) return;
    state.editingProxyId = proxyId;
    hideError();
    els.proxyFormTitle.textContent = "Edit proxy";
    els.proxySubmit.textContent = "Save changes";
    els.cancelEdit.hidden = false;
    els.proxyName.value = proxy.name;
    els.proxyHost.value = proxy.host;
    els.proxyPort.value = String(proxy.port);
    els.proxyName.focus();
    els.proxyName.select();
  }

  async function submitProxyForm(event) {
    event.preventDefault();
    hideError();

    const checked = P.validateProxyInput({
      name: els.proxyName.value,
      host: els.proxyHost.value,
      port: els.proxyPort.value,
    });
    if (checked.error) {
      showError(checked.error);
      return;
    }

    const editingId = state.editingProxyId;
    const proxies = state.settings.proxies;

    const duplicateName = proxies.find(
      (proxy) => proxy.id !== editingId && proxy.name.toLowerCase() === checked.value.name.toLowerCase()
    );
    if (duplicateName) {
      showError(`A proxy named “${checked.value.name}” already exists.`);
      els.proxyName.focus();
      return;
    }

    const duplicateAddr = proxies.find(
      (proxy) =>
        proxy.id !== editingId &&
        proxy.host === checked.value.host &&
        proxy.port === checked.value.port
    );
    if (duplicateAddr) {
      showError(`A proxy for ${checked.value.host}:${checked.value.port} already exists.`);
      els.proxyHost.focus();
      return;
    }

    if (editingId) {
      const updated = proxies.map((proxy) =>
        proxy.id === editingId ? { ...proxy, ...checked.value } : proxy
      );
      const ok = await applySettings({ proxies: updated });
      if (ok) resetProxyForm();
      return;
    }

    if (proxies.length >= P.MAX_PROXIES) {
      showError(`You can save up to ${P.MAX_PROXIES} proxies.`);
      return;
    }

    const proxy = { id: makeProxyId(), ...checked.value };
    const ok = await applySettings({
      proxies: [...proxies, proxy],
      activeProxyId: proxy.id,
    });
    if (ok) resetProxyForm();
  }

  /* ---------- wiring ---------- */

  els.palette.addEventListener("click", (event) => {
    const button = event.target.closest(".swatch");
    if (!button) return;
    setColor(button.dataset.color);
  });

  els.clear.addEventListener("click", () => setColor(null));

  els.tabColorBtn.addEventListener("click", () => switchTab("color"));
  els.tabProxyBtn.addEventListener("click", () => switchTab("proxies"));
  for (const button of [els.tabColorBtn, els.tabProxyBtn]) {
    button.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      const next = state.activeTab === "color" ? "proxies" : "color";
      switchTab(next);
      (next === "color" ? els.tabColorBtn : els.tabProxyBtn).focus();
    });
  }

  els.proxyBarInfo.addEventListener("click", () => {
    switchTab("proxies");
    if (state.settings.proxies.length === 0) els.proxyName.focus();
  });

  els.proxyEnabled.addEventListener("change", async () => {
    const ok = await applySettings({ proxyEnabled: els.proxyEnabled.checked });
    if (!ok) renderProxyBar();
  });

  els.proxyList.addEventListener("click", (event) => {
    const editButton = event.target.closest("[data-edit-proxy]");
    if (editButton) {
      startEdit(editButton.dataset.editProxy);
      return;
    }
    const removeButton = event.target.closest("[data-remove-proxy]");
    if (removeButton) {
      removeProxy(removeButton.dataset.removeProxy);
      return;
    }
    const selectButton = event.target.closest("[data-select-proxy]");
    if (selectButton) selectProxy(selectButton.dataset.selectProxy);
  });

  els.proxyForm.addEventListener("submit", submitProxyForm);
  els.cancelEdit.addEventListener("click", () => resetProxyForm());
  for (const input of [els.proxyName, els.proxyHost, els.proxyPort]) {
    input.addEventListener("input", hideError);
  }

  els.updateBtn.addEventListener("click", checkForUpdates);

  async function init() {
    els.versionLabel.textContent = `v${api.runtime.getManifest().version}`;
    const isFirefox = /firefox/i.test(navigator.userAgent);
    if (isFirefox && api.contextualIdentities) {
      els.sessionNote.textContent =
        "Each color uses its own Firefox container: separate cookies and storage.";
      els.sessionNote.hidden = false;
    } else if (!isFirefox) {
      els.sessionNote.textContent =
        "Each color uses its own Chrome session: separate cookies and storage.";
      els.sessionNote.hidden = false;
    }
    buildPalette();
    resetProxyForm();
    renderColor();
    switchTab("color");
    renderProxyBar();
    renderProxyList();

    try {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!tab || tab.id === undefined || tab.id === null) {
        throw new Error("No active tab found.");
      }
      state.tabId = tab.id;
      const response = await send({ type: "get-state", tabId: tab.id });
      state.color = response && response.color ? response.color : null;
      if (response && response.settings) applyServerSettings(response.settings);
      renderColor();
      renderProxyBar();
      renderProxyList();
    } catch (error) {
      showError(error.message || String(error));
    }
  }

  init();
})();
