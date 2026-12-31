/*
 * Shared background logic for both the Chrome MV3 and Firefox MV2 builds.
 *
 * Platform-specific code calls KitsuneBackground.start(api, hooks) and supplies:
 *   - onTabColorsChanged(tabColors): sync header injection for Chrome DNR /
 *     update the in-memory map used by the Firefox webRequest listener.
 *   - onSettingsChanged(settings): apply proxy configuration.
 */
(function (root) {
  "use strict";

  const P = root.KitsuneColors;

  const MAX_PROXIES = P.MAX_PROXIES;

  function makeUniqueId(candidate, usedIds) {
    const base = P.isValidProxyId(candidate) ? candidate : "proxy";
    let id = base;
    let suffix = 2;
    while (usedIds.has(id)) {
      const tail = "-" + suffix++;
      id = base.slice(0, Math.max(1, 64 - tail.length)) + tail;
    }
    usedIds.add(id);
    return id;
  }

  function sanitizeProxy(raw, usedIds, forcedId) {
    const fields = P.cleanProxyFields(raw);
    if (!fields) return null;
    const candidate = forcedId || (raw && raw.id);
    const id = makeUniqueId(P.isValidProxyId(candidate) ? candidate : "proxy", usedIds);
    return { id, name: fields.name, host: fields.host, port: fields.port };
  }

  /*
   * Accepts the current settings shape:
   *   { proxyEnabled, proxies: [{ id, name, host, port }], activeProxyId }
   * and migrates the older shapes:
   *   1.1  { proxyEnabled, profiles: [port...], activePort }
   *   1.0  { proxyEnabled, proxyHost, proxyPort }
   */
  function normalizeSettings(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const usedIds = new Set();
    const proxies = [];
    let legacyActiveId = null;

    if (Array.isArray(source.proxies)) {
      for (const item of source.proxies.slice(0, MAX_PROXIES)) {
        const proxy = sanitizeProxy(item, usedIds);
        if (proxy) proxies.push(proxy);
      }
    } else if (Array.isArray(source.profiles)) {
      const legacyActivePort = P.parsePort(source.activePort);
      for (const item of source.profiles.slice(0, MAX_PROXIES)) {
        const port = P.parsePort(item);
        if (port === null) continue;
        if (proxies.some((proxy) => proxy.host === "127.0.0.1" && proxy.port === port)) continue;
        const proxy = sanitizeProxy(
          { name: `Burp ${port}`, host: "127.0.0.1", port },
          usedIds,
          `legacy-${port}`
        );
        if (!proxy) continue;
        proxies.push(proxy);
        if (legacyActiveId === null && legacyActivePort === port) legacyActiveId = proxy.id;
      }
    } else if (source.proxyPort !== undefined) {
      const port = P.parsePort(source.proxyPort);
      if (port !== null) {
        const proxy = sanitizeProxy(
          { name: "Burp", host: "127.0.0.1", port },
          usedIds,
          P.DEFAULT_PROXY.id
        );
        if (proxy) {
          proxies.push(proxy);
          legacyActiveId = proxy.id;
        }
      }
    } else {
      const proxy = sanitizeProxy(P.DEFAULT_PROXY, usedIds, P.DEFAULT_PROXY.id);
      if (proxy) proxies.push(proxy);
    }

    let activeProxyId = null;
    if (
      typeof source.activeProxyId === "string" &&
      proxies.some((proxy) => proxy.id === source.activeProxyId)
    ) {
      activeProxyId = source.activeProxyId;
    } else if (legacyActiveId && proxies.some((proxy) => proxy.id === legacyActiveId)) {
      activeProxyId = legacyActiveId;
    } else if (proxies.length > 0) {
      activeProxyId = proxies[0].id;
    }

    return {
      proxyEnabled: Boolean(source.proxyEnabled) && activeProxyId !== null,
      proxies,
      activeProxyId,
    };
  }

  function applySettingsPatch(current, incoming) {
    const merged = { ...current };
    if (!incoming || typeof incoming !== "object") return merged;
    for (const key of ["proxyEnabled", "proxies", "activeProxyId"]) {
      if (Object.prototype.hasOwnProperty.call(incoming, key)) {
        merged[key] = incoming[key];
      }
    }
    return merged;
  }

  function sanitizeTabColors(raw) {
    const clean = {};
    if (!raw || typeof raw !== "object") return clean;
    for (const [key, value] of Object.entries(raw)) {
      const tabId = Number(key);
      if (Number.isInteger(tabId) && tabId >= 0 && P.isValid(value)) {
        clean[String(tabId)] = value;
      }
    }
    return clean;
  }

  function start(api, hooks) {
    hooks = hooks || {};
    const sessionArea = api.storage.session || api.storage.local;
    const action = api.action || api.browserAction || null;

    const state = {
      tabColors: {},
      settings: normalizeSettings(null),
    };

    let queue = Promise.resolve();

    /* ---------- persistence ---------- */

    const loadTabColors = async () => {
      const stored = await sessionArea.get(P.TAB_COLORS_KEY);
      return sanitizeTabColors(stored && stored[P.TAB_COLORS_KEY]);
    };
    const saveTabColors = () => sessionArea.set({ [P.TAB_COLORS_KEY]: state.tabColors });

    const loadSettings = async () => {
      const stored = await api.storage.local.get(P.SETTINGS_KEY);
      return normalizeSettings(stored && stored[P.SETTINGS_KEY]);
    };
    const saveSettings = () => api.storage.local.set({ [P.SETTINGS_KEY]: state.settings });

    const callHook = async (name, payload) => {
      if (typeof hooks[name] !== "function") return;
      try {
        await hooks[name](payload);
      } catch (error) {
        console.error(`[Kitsune] ${name} hook failed:`, error);
      }
    };

    /* ---------- tab visuals ---------- */

    const tabGroupsAvailable = Boolean(
      api.tabs &&
        typeof api.tabs.group === "function" &&
        api.tabGroups &&
        typeof api.tabGroups.update === "function" &&
        typeof api.tabGroups.get === "function"
    );
    const groupIdNone =
      api.tabGroups && typeof api.tabGroups.TAB_GROUP_ID_NONE === "number"
        ? api.tabGroups.TAB_GROUP_ID_NONE
        : -1;
    const isOwnGroup = (group) =>
      Boolean(
        group &&
          (group.title === P.GROUP_TITLE ||
            (Array.isArray(P.LEGACY_GROUP_TITLES) && P.LEGACY_GROUP_TITLES.includes(group.title)))
      );

    const setBadge = async (tabId, color) => {
      if (!action) return;
      try {
        await action.setBadgeBackgroundColor({ tabId, color: color.hex });
        if (typeof action.setBadgeTextColor === "function") {
          await action.setBadgeTextColor({ tabId, color: "#101218" });
        }
        await action.setBadgeText({ tabId, text: "■" });
      } catch (_) {
        /* tab may already be gone */
      }
    };

    const clearBadge = async (tabId) => {
      if (!action) return;
      try {
        await action.setBadgeText({ tabId, text: "" });
      } catch (_) {
        /* tab may already be gone */
      }
    };

    const paintTab = async (tabId, colorId) => {
      let tab;
      try {
        tab = await api.tabs.get(tabId);
      } catch (_) {
        return; // tab closed
      }
      const color = colorId ? P.get(colorId) : null;
      const isGrouped = typeof tab.groupId === "number" && tab.groupId !== groupIdNone;

      if (!color) {
        await clearBadge(tabId);
        if (tabGroupsAvailable && isGrouped) {
          try {
            const group = await api.tabGroups.get(tab.groupId);
            if (isOwnGroup(group)) {
              await api.tabs.ungroup([tabId]);
            }
          } catch (_) {
            /* ignore */
          }
        }
        return;
      }

      if (tabGroupsAvailable) {
        if (isGrouped) {
          try {
            const group = await api.tabGroups.get(tab.groupId);
            if (isOwnGroup(group)) {
              await api.tabGroups.update(tab.groupId, {
                color: color.group,
                title: P.GROUP_TITLE,
              });
              await clearBadge(tabId);
              return;
            }
          } catch (_) {
            /* fall through */
          }
          // The tab belongs to a group the user created: leave it alone and
          // show the color with a badge instead.
          await setBadge(tabId, color);
          return;
        }

        try {
          const groupId = await api.tabs.group({ tabIds: [tabId] });
          await api.tabGroups.update(groupId, {
            color: color.group,
            title: P.GROUP_TITLE,
          });
          await clearBadge(tabId);
          return;
        } catch (_) {
          /* fall back to the badge */
        }
      }

      await setBadge(tabId, color);
    };

    /* ---------- state mutations ---------- */

    const applyColor = async (tabId, colorId) => {
      const next = colorId || null;
      let targetTabId = tabId;
      let contextResult = null;

      // Platform hook (Firefox): move the tab into its per-color container
      // before storing the color, so the first navigation already uses the
      // right container.
      if (typeof hooks.prepareTabContext === "function") {
        try {
          contextResult = await hooks.prepareTabContext(tabId, next);
        } catch (error) {
          console.error("[Kitsune] prepareTabContext failed:", error);
        }
        if (contextResult && Number.isInteger(contextResult.tabId) && contextResult.tabId >= 0) {
          targetTabId = contextResult.tabId;
        }
      }

      const oldKey = String(tabId);
      const key = String(targetTabId);
      let changed = false;

      if (key !== oldKey && state.tabColors[oldKey] !== undefined) {
        delete state.tabColors[oldKey];
        changed = true;
      }

      if (next === null) {
        if (state.tabColors[key] !== undefined) {
          delete state.tabColors[key];
          changed = true;
        }
      } else if (state.tabColors[key] !== next) {
        state.tabColors[key] = next;
        changed = true;
      }

      if (changed) {
        await saveTabColors();
        await callHook("onTabColorsChanged", { ...state.tabColors });
      }

      await paintTab(targetTabId, next);

      if (contextResult && typeof contextResult.afterApply === "function") {
        try {
          await contextResult.afterApply();
        } catch (error) {
          console.error("[Kitsune] afterApply failed:", error);
        }
      }

      if (typeof hooks.onColorApplied === "function") {
        try {
          await hooks.onColorApplied(targetTabId, next, changed);
        } catch (error) {
          console.error("[Kitsune] onColorApplied failed:", error);
        }
      }
      return targetTabId;
    };

    /* ---------- startup ---------- */

    const ready = (async () => {
      const [storedColors, storedSettings] = await Promise.all([loadTabColors(), loadSettings()]);
      state.tabColors = storedColors;
      state.settings = storedSettings;

      // Drop colors belonging to tabs that no longer exist (e.g. after a crash).
      try {
        const tabs = await api.tabs.query({});
        const alive = new Set(tabs.map((tab) => tab.id));
        let changed = false;
        for (const key of Object.keys(state.tabColors)) {
          if (!alive.has(Number(key))) {
            delete state.tabColors[key];
            changed = true;
          }
        }
        if (changed) await saveTabColors();
      } catch (_) {
        /* ignore */
      }

      await callHook("onTabColorsChanged", { ...state.tabColors });
      await callHook("onSettingsChanged", { ...state.settings });
    })().catch((error) => console.error("[Kitsune] background init failed:", error));

    const enqueue = (task) => {
      const run = queue.then(async () => {
        await ready;
        return task();
      });
      queue = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    };

    /* ---------- message handling ---------- */

    const handleMessage = async (message) => {
      switch (message.type) {
        case "get-state": {
          const tabId = Number(message.tabId);
          return {
            color: state.tabColors[String(tabId)] || null,
            settings: { ...state.settings },
          };
        }
        case "set-color": {
          const tabId = Number(message.tabId);
          if (!Number.isInteger(tabId) || tabId < 0) throw new Error("Invalid tab id");
          const colorId = message.colorId ? String(message.colorId) : null;
          if (colorId !== null && !P.isValid(colorId)) throw new Error("Unknown color");
          const targetTabId = await applyColor(tabId, colorId);
          return { ok: true, color: colorId, tabId: targetTabId };
        }
        case "set-settings": {
          const merged = applySettingsPatch(state.settings, message.settings);
          const next = normalizeSettings(merged);
          const changed = JSON.stringify(next) !== JSON.stringify(state.settings);
          state.settings = next;
          if (changed) {
            await saveSettings();
            await callHook("onSettingsChanged", { ...state.settings });
          }
          return { ok: true, settings: { ...state.settings } };
        }
        default:
          throw new Error(`Unknown message type: ${message.type}`);
      }
    };

    const CORE_MESSAGE_TYPES = new Set(["get-state", "set-color", "set-settings"]);

    api.runtime.onMessage.addListener((message, sender, sendResponse) => {
      // Accept messages only from this extension's own pages.
      if (!sender || sender.id !== api.runtime.id) return undefined;
      if (!message || typeof message.type !== "string") return undefined;
      if (!CORE_MESSAGE_TYPES.has(message.type)) {
        return typeof hooks.onMessage === "function" ? hooks.onMessage(message, sender, sendResponse) : undefined;
      }
      enqueue(() => handleMessage(message)).then(
        (response) => {
          try {
            sendResponse(response);
          } catch (_) {
            /* popup closed */
          }
        },
        (error) => {
          try {
            sendResponse({ error: (error && error.message) || String(error) });
          } catch (_) {
            /* popup closed */
          }
        }
      );
      return true;
    });

    /* ---------- tab lifecycle ---------- */

    api.tabs.onRemoved.addListener((tabId) => {
      enqueue(async () => {
        const key = String(tabId);
        if (!state.tabColors[key]) return;
        delete state.tabColors[key];
        await saveTabColors();
        await callHook("onTabColorsChanged", { ...state.tabColors });
      });
    });

    // Chrome only: a prerendered tab replaces another tab.
    if (api.tabs.onReplaced && typeof api.tabs.onReplaced.addListener === "function") {
      api.tabs.onReplaced.addListener((addedTabId, removedTabId) => {
        enqueue(async () => {
          const oldKey = String(removedTabId);
          const colorId = state.tabColors[oldKey];
          if (!colorId) return;
          delete state.tabColors[oldKey];
          state.tabColors[String(addedTabId)] = colorId;
          await saveTabColors();
          await callHook("onTabColorsChanged", { ...state.tabColors });
          await paintTab(addedTabId, colorId);
        });
      });
    }

    // A new tab opened from a colored tab inherits its color.
    if (api.tabs.onCreated && typeof api.tabs.onCreated.addListener === "function") {
      api.tabs.onCreated.addListener((tab) => {
        if (!tab || tab.id === undefined || tab.id === null) return;
        if (tab.openerTabId === undefined || tab.openerTabId === null) return;
        const newTabId = tab.id;
        const openerId = tab.openerTabId;
        enqueue(async () => {
          const inherited = state.tabColors[String(openerId)];
          if (!inherited || state.tabColors[String(newTabId)]) return;
          await applyColor(newTabId, inherited);
        });
      });
    }

    // Keep colors in sync when tabs move in or out of Kitsune tab groups.
    if (api.tabs.onUpdated && typeof api.tabs.onUpdated.addListener === "function") {
      api.tabs.onUpdated.addListener((tabId, changeInfo) => {
        if (!changeInfo || changeInfo.groupId === undefined) return;
        const groupId = changeInfo.groupId;
        enqueue(async () => {
          const key = String(tabId);
          const existing = state.tabColors[key];

          if (groupId === groupIdNone) {
            // Dragged out of the group (or ungrouped): drop the color.
            if (existing) {
              delete state.tabColors[key];
              await saveTabColors();
              await callHook("onTabColorsChanged", { ...state.tabColors });
              await clearBadge(tabId);
            }
            return;
          }

          if (existing) return;
          if (!tabGroupsAvailable) return;

          try {
            const group = await api.tabGroups.get(groupId);
            if (!isOwnGroup(group)) return;
            const color = P.fromGroupColor(group.color);
            if (color) await applyColor(tabId, color.id);
          } catch (_) {
            /* ignore */
          }
        });
      });
    }
  }

  root.KitsuneBackground = Object.freeze({ start });
})(typeof globalThis !== "undefined" ? globalThis : self);
