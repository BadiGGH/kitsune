/*
 * Chrome MV3 background service worker.
 *
 * - Header injection + cookie isolation via declarativeNetRequest session rules
 *   scoped by tab ids (one cookie jar per color).
 * - Set-Cookie is captured with an observational webRequest listener before the
 *   DNR response rule removes it from the page.
 * - The MAIN-world content script gets the tab's color and visible cookie
 *   snapshot through a synchronous DNR-redirected beacon (ctr.localhost).
 * - Proxy via chrome.proxy.settings.
 */
importScripts("../common/colors.js", "../common/cookie-jar.js", "../common/background-core.js");

const api = chrome;

const COOKIE_JARS_KEY = "cookieJars";
const BEACON_PREFIX = "|http://ctr.localhost/whoami";
const EMPTY_BEACON = "data:application/json,%7B%7D";
const MAX_REGEX_RULES = 900;
const MAX_SESSION_RULES = 4900;

const ALL_RESOURCE_TYPES = [
  "main_frame",
  "sub_frame",
  "stylesheet",
  "script",
  "image",
  "font",
  "object",
  "xmlhttprequest",
  "ping",
  "csp_report",
  "media",
  "websocket",
  "webtransport",
  "webbundle",
  "other",
];

let tabColorsCache = {};
let cookieJars = {};
const pendingCookieUpdates = Object.create(null);
const reloadAfterSync = new Set();
const jarReady = (async () => {
  const stored = await api.storage.local.get(COOKIE_JARS_KEY);
  cookieJars = KitsuneCookies.sanitizeJars(stored && stored[COOKIE_JARS_KEY], KitsuneColors.isValid);
})().catch((error) => {
  console.error("[Kitsune] failed to load cookie jars:", error);
});

let stateQueue = Promise.resolve();
function queueState(task) {
  const run = stateQueue.then(task);
  stateQueue = run.catch((error) => {
    console.error("[Kitsune] Chrome state task failed:", error);
  });
  return run;
}

function saveJars() {
  return api.storage.local.set({ [COOKIE_JARS_KEY]: cookieJars });
}

/* ---------- DNR rule builder ---------- */

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}


const MULTI_LEVEL_SUFFIXES = new Set([
  "co.uk", "org.uk", "ac.uk", "gov.uk", "me.uk", "com.au", "net.au", "org.au",
  "co.jp", "ne.jp", "or.jp", "com.br", "com.cn", "com.tr", "co.in", "com.mx",
  "co.nz", "co.za", "com.sg", "com.hk", "co.kr", "com.tw", "com.ar", "com.co",
  "com.pe", "com.my", "co.id", "co.th", "com.vn", "com.ph", "com.pk", "com.ua",
  "com.ru", "co.il", "com.sa", "com.eg",
]);

function siteOf(host) {
  const value = String(host || "").toLowerCase();
  if (!value || value === "localhost") return value;
  if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(value)) return value;
  const labels = value.split(".");
  if (labels.length <= 2) return value;
  const lastTwo = labels.slice(-2).join(".");
  if (MULTI_LEVEL_SUFFIXES.has(lastTwo)) return labels.slice(-3).join(".");
  return lastTwo;
}

function headerForHost(jar, host, secure) {
  const parts = [];
  const now = Date.now();
  for (const cookie of jar) {
    if (cookie.expirationTime !== null && cookie.expirationTime <= now) continue;
    if (cookie.secure && !secure) continue;
    if (!KitsuneCookies.domainMatches(cookie, host)) continue;
    parts.push(`${cookie.name}=${cookie.value}`);
  }
  return parts.join("; ");
}

function headerForDomainSubdomains(jar, domain, secure) {
  const parts = [];
  const now = Date.now();
  for (const cookie of jar) {
    if (cookie.hostOnly) continue;
    if (cookie.expirationTime !== null && cookie.expirationTime <= now) continue;
    if (cookie.secure && !secure) continue;
    if (domain === cookie.domain || domain.endsWith("." + cookie.domain)) {
      parts.push(`${cookie.name}=${cookie.value}`);
    }
  }
  return parts.join("; ");
}

function buildRules() {
  const rules = [];
  let regexRules = 0;

  // Default beacon for plain (uncolored) tabs.
  rules.push({
    priority: 1,
    action: { type: "redirect", redirect: { url: EMPTY_BEACON } },
    condition: { urlFilter: BEACON_PREFIX },
  });

  const tabsByColor = {};
  for (const [tabIdKey, colorId] of Object.entries(tabColorsCache)) {
    const tabId = Number(tabIdKey);
    if (!Number.isInteger(tabId) || tabId < 0 || !KitsuneColors.isValid(colorId)) continue;
    (tabsByColor[colorId] = tabsByColor[colorId] || []).push(tabId);
  }

  function addRegexRule(rule) {
    if (regexRules >= MAX_REGEX_RULES || rules.length >= MAX_SESSION_RULES) {
      console.warn("[Kitsune] DNR rule budget reached; skipping cookie rule");
      return;
    }
    regexRules++;
    rules.push(rule);
  }

  function addCookieRule(tabIds, host, includeSubdomains, jar) {
    const labels = host.split(".").length;
    const escaped = escapeRegex(host);
    const hostPattern = includeSubdomains
      ? `(?:[^/]+\\.)+${escaped}`
      : escaped;
    const regexBase = `^https?://${hostPattern}(?::\\d+)?/`;
    const priority = includeSubdomains ? 100 + labels : 500 + labels;

    const httpsHeader = includeSubdomains
      ? headerForDomainSubdomains(jar, host, true)
      : headerForHost(jar, host, true);
    const httpHeader = includeSubdomains
      ? headerForDomainSubdomains(jar, host, false)
      : headerForHost(jar, host, false);

    const makeRule = (pattern, header) => ({
      priority,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: "cookie", operation: "set", value: header }],
      },
      condition: {
        tabIds,
        regexFilter: pattern,
        resourceTypes: ALL_RESOURCE_TYPES,
      },
    });

    if (!httpsHeader) return;
    if (httpsHeader === httpHeader) {
      addRegexRule(makeRule(regexBase, httpsHeader));
      return;
    }
    addRegexRule(makeRule(regexBase.replace("^https?://", "^https://"), httpsHeader));
    if (httpHeader) addRegexRule(makeRule(regexBase.replace("^https?://", "^http://"), httpHeader));
  }

  for (const [colorId, tabIds] of Object.entries(tabsByColor)) {
    const color = KitsuneColors.get(colorId);
    if (!color) continue;

    // Header color rule.
    rules.push({
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: KitsuneColors.HEADER, operation: "set", value: color.header }],
      },
      condition: { tabIds, resourceTypes: ALL_RESOURCE_TYPES },
    });

    // Base rule: never use the profile's real cookies or let the page set them.
    rules.push({
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [{ header: "cookie", operation: "remove" }],
        responseHeaders: [{ header: "set-cookie", operation: "remove" }],
      },
      condition: { tabIds, resourceTypes: ALL_RESOURCE_TYPES },
    });

    // Generic per-color beacon (no cookies) plus one scoped beacon per site,
    // so a page only receives script-visible cookies for its own site.
    const jar = cookieJars[colorId] || [];
    rules.push({
      priority: 2,
      action: {
        type: "redirect",
        redirect: {
          url: "data:application/json," + encodeURIComponent(JSON.stringify({ color: colorId, cookies: [] })),
        },
      },
      condition: { tabIds, urlFilter: BEACON_PREFIX },
    });
    const siteGroups = new Map();
    for (const cookie of KitsuneCookies.beaconCookies(jar)) {
      const site = siteOf(cookie.domain);
      if (!site) continue;
      const list = siteGroups.get(site);
      if (list) list.push(cookie);
      else siteGroups.set(site, [cookie]);
    }
    for (const [site, cookies] of siteGroups) {
      const payload = { color: colorId, cookies };
      rules.push({
        priority: 10 + site.split(".").length,
        action: {
          type: "redirect",
          redirect: { url: "data:application/json," + encodeURIComponent(JSON.stringify(payload)) },
        },
        condition: { tabIds, urlFilter: BEACON_PREFIX, initiatorDomains: [site] },
      });
    }

    // Cookie header rules per host / domain.
    const exactHosts = new Set();
    const domainCookies = new Set();
    for (const cookie of jar) {
      if (cookie.expirationTime !== null && cookie.expirationTime <= Date.now()) continue;
      exactHosts.add(cookie.domain);
      if (!cookie.hostOnly) domainCookies.add(cookie.domain);
    }
    for (const host of exactHosts) {
      addCookieRule(tabIds, host, false, jar);
    }
    for (const domain of domainCookies) {
      addCookieRule(tabIds, domain, true, jar);
    }
  }

  return rules;
}

async function syncRules() {
  const existing = await api.declarativeNetRequest.getSessionRules();
  const built = buildRules();
  const addRules = built.map((rule, index) => ({ ...rule, id: index + 1 }));
  await api.declarativeNetRequest.updateSessionRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules,
  });
}

/* ---------- proxy ---------- */

async function applyProxy(settings) {
  const proxy = KitsuneColors.getActiveProxy(settings);
  if (!settings.proxyEnabled || !proxy) {
    await api.proxy.settings.clear({ scope: "regular" });
    return;
  }

  await api.proxy.settings.set({
    value: {
      mode: "fixed_servers",
      rules: {
        singleProxy: {
          scheme: "http",
          host: proxy.host,
          port: Number(proxy.port),
        },
      },
    },
    scope: "regular",
  });
}

/* ---------- cookie snapshots ---------- */

async function broadcastSnapshots(colorId) {
  const cookies = KitsuneCookies.beaconCookies(cookieJars[colorId] || []);
  for (const [tabIdKey, tabColor] of Object.entries(tabColorsCache)) {
    if (tabColor !== colorId) continue;
    try {
      await api.tabs.sendMessage(Number(tabIdKey), {
        type: "kitsune-cookie-snapshot",
        color: colorId,
        cookies,
      });
    } catch (_) {
      /* tab has no content script yet or is closed */
    }
  }
}

/* ---------- hooks ---------- */

async function onTabColorsChanged(colors) {
  return queueState(async () => {
    tabColorsCache = { ...colors };
    await jarReady;
    await syncRules();
  });
}

function onSettingsChanged(settings) {
  return applyProxy(settings);
}

function onColorApplied(tabId, colorId, changed) {
  if (!changed) return;
  return (async () => {
    try {
      const tab = await api.tabs.get(tabId);
      if (tab && typeof tab.url === "string" && /^https?:/i.test(tab.url)) {
        await api.tabs.reload(tabId);
      }
    } catch (_) {
      /* ignore */
    }
  })();
}

function onMessage(message, sender, sendResponse) {
  if (!message || message.type !== "content-cookie-set") return undefined;
  if (!sender || !sender.tab || !Number.isInteger(sender.tab.id)) return undefined;

  const tabId = sender.tab.id;
  const url = sender.url || sender.tab.url || "";
  const value = typeof message.value === "string" ? message.value : "";

  queueState(async () => {
    await jarReady;
    const colorId = tabColorsCache[String(tabId)];
    if (!colorId || !value || value.length > 4096) return;
    const jar = cookieJars[colorId] || [];
    if (!KitsuneCookies.applyDocumentCookie(jar, value, url)) return;
    cookieJars[colorId] = jar;
    await saveJars();
    await syncRules();
    await broadcastSnapshots(colorId);
  }).then(
    () => {
      try {
        sendResponse({ ok: true });
      } catch (_) {
        /* ignore */
      }
    },
    () => {
      try {
        sendResponse({ ok: false });
      } catch (_) {
        /* ignore */
      }
    }
  );
  return true;
}

/* ---------- observational Set-Cookie capture ---------- */

// If a top-level navigation starts while a Set-Cookie update is still being
// compiled into DNR rules, that navigation may have missed the new cookie.
// Reload it once the updated rules are active.
api.webRequest.onBeforeRequest.addListener(
  (details) => {
    if (details.tabId === undefined || details.tabId < 0) return;
    const colorId = tabColorsCache[String(details.tabId)];
    if (!colorId) return;
    if ((pendingCookieUpdates[colorId] || 0) > 0) {
      reloadAfterSync.add(details.tabId);
    }
  },
  { urls: ["<all_urls>"], types: ["main_frame"] }
);

api.webRequest.onHeadersReceived.addListener(
  (details) => {
    if (details.tabId === undefined || details.tabId < 0) return;
    const colorId = tabColorsCache[String(details.tabId)];
    if (!colorId) return;
    const values = [];
    for (const header of details.responseHeaders || []) {
      if (header && typeof header.name === "string" && header.name.toLowerCase() === "set-cookie" && typeof header.value === "string") {
        values.push(header.value);
      }
    }
    if (values.length === 0) return;

    pendingCookieUpdates[colorId] = (pendingCookieUpdates[colorId] || 0) + 1;
    queueState(async () => {
      try {
        await jarReady;
        if (!tabColorsCache[String(details.tabId)]) return;
        const jar = cookieJars[colorId] || [];
        if (KitsuneCookies.applySetCookies(jar, details.url, values)) {
          cookieJars[colorId] = jar;
          await saveJars();
          await syncRules();
          await broadcastSnapshots(colorId);
        }
      } finally {
        pendingCookieUpdates[colorId] = Math.max(0, (pendingCookieUpdates[colorId] || 0) - 1);
        if (pendingCookieUpdates[colorId] === 0) {
          const toReload = [...reloadAfterSync];
          reloadAfterSync.clear();
          for (const tabId of toReload) {
            const currentColor = tabColorsCache[String(tabId)];
            if (!currentColor) continue;
            if (currentColor !== colorId) continue;
            try {
              await api.tabs.reload(tabId);
            } catch (_) {
              /* tab closed */
            }
          }
        }
      }
    });
  },
  { urls: ["<all_urls>"] },
  ["responseHeaders", "extraHeaders"]
);

KitsuneBackground.start(api, {
  onTabColorsChanged,
  onSettingsChanged,
  onColorApplied,
  onMessage,
});
