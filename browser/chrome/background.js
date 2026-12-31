/*
 * Chrome MV3 service worker.
 *
 * Header injection: declarativeNetRequest session rules scoped to the tab id
 * (session rules are the only kind that support `tabIds` conditions).
 * Proxy: chrome.proxy.settings (global "regular" scope).
 */
importScripts("../common/colors.js", "../common/background-core.js");

const api = chrome;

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

async function syncHeaderRules(tabColors) {
  const existing = await api.declarativeNetRequest.getSessionRules();
  const addRules = [];

  for (const [tabIdKey, colorId] of Object.entries(tabColors)) {
    const tabId = Number(tabIdKey);
    const color = KitsuneColors.get(colorId);
    if (!color || !Number.isInteger(tabId) || tabId <= 0) continue;

    addRules.push({
      id: tabId,
      priority: 1,
      action: {
        type: "modifyHeaders",
        requestHeaders: [
          { header: KitsuneColors.HEADER, operation: "set", value: color.header },
        ],
      },
      condition: {
        tabIds: [tabId],
        resourceTypes: ALL_RESOURCE_TYPES,
      },
    });
  }

  await api.declarativeNetRequest.updateSessionRules({
    removeRuleIds: existing.map((rule) => rule.id),
    addRules,
  });
}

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

KitsuneBackground.start(api, {
  onTabColorsChanged: syncHeaderRules,
  onSettingsChanged: applyProxy,
});
