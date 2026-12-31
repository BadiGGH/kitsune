/*
 * Firefox MV2 background page.
 *
 * Header injection: blocking webRequest.onBeforeSendHeaders listener that adds
 * X-Kitsune-Color to requests originating from a colored tab.
 * Proxy: browser.proxy.onRequest, registered only while the proxy is enabled
 * (so system proxy settings are left untouched when it is off).
 */
(function () {
  "use strict";

  const api = browser;

  let tabColors = {};
  let proxySettings = { ...KitsuneColors.DEFAULT_SETTINGS };
  let proxyListenerRegistered = false;

  function proxyListener() {
    const proxy = KitsuneColors.getActiveProxy(proxySettings);
    if (!proxySettings.proxyEnabled || !proxy) {
      return { type: "direct" };
    }
    return {
      type: "http",
      host: proxy.host,
      port: Number(proxy.port),
    };
  }

  function onSettingsChanged(settings) {
    proxySettings = { ...settings };
    const shouldProxy = Boolean(settings.proxyEnabled && KitsuneColors.getActiveProxy(settings));
    if (shouldProxy) {
      if (!proxyListenerRegistered) {
        api.proxy.onRequest.addListener(proxyListener, { urls: ["<all_urls>"] });
        proxyListenerRegistered = true;
      }
    } else if (proxyListenerRegistered) {
      api.proxy.onRequest.removeListener(proxyListener);
      proxyListenerRegistered = false;
    }
  }

  function onTabColorsChanged(colors) {
    tabColors = { ...colors };
  }

  async function ensureContainer(colorId) {
    if (!api.contextualIdentities) return null;
    const color = KitsuneColors.get(colorId);
    if (!color) return null;

    const name = `Kitsune ${color.label}`;
    const identities = await api.contextualIdentities.query({});
    const existing = identities.find((identity) => identity.name === name);
    if (existing) return existing.cookieStoreId;

    const created = await api.contextualIdentities.create({
      name,
      color: color.container,
      icon: "fingerprint",
    });
    return created.cookieStoreId;
  }

  /*
   * Each color gets its own Firefox container so separate colors have separate
   * cookies and storage. An existing tab cannot change container in place, so
   * it is recreated in the target container at about:blank, then afterApply
   * navigates to the original URL once the color header is active for the new
   * tab id.
   */
  async function prepareTabContext(tabId, colorId) {
    if (!colorId || !api.contextualIdentities) return null;

    let tab;
    try {
      tab = await api.tabs.get(tabId);
    } catch (_) {
      return null;
    }
    if (!tab || typeof tab.cookieStoreId !== "string") return null;

    let cookieStoreId;
    try {
      cookieStoreId = await ensureContainer(colorId);
    } catch (error) {
      console.error("[Kitsune] could not open Firefox container:", error);
      return null;
    }
    if (!cookieStoreId || tab.cookieStoreId === cookieStoreId) return null;

    const originalUrl =
      (typeof tab.pendingUrl === "string" && tab.pendingUrl) ||
      (typeof tab.url === "string" ? tab.url : "");
    let created;
    try {
      created = await api.tabs.create({
        url: "about:blank",
        cookieStoreId,
        active: Boolean(tab.active),
        pinned: Boolean(tab.pinned),
        index: tab.index,
        windowId: tab.windowId,
      });
    } catch (error) {
      console.error("[Kitsune] could not move tab into container:", error);
      return null;
    }

    try {
      await api.tabs.remove(tabId);
    } catch (_) {
      /* old tab may already be gone */
    }

    return {
      tabId: created.id,
      afterApply: async () => {
        if (!originalUrl) return;
        try {
          await api.tabs.update(created.id, { url: originalUrl });
        } catch (_) {
          /* about: pages may not be restorable; leave the blank tab open */
        }
      },
    };
  }

  api.webRequest.onBeforeSendHeaders.addListener(
    (details) => {
      const tabId = details.tabId;
      if (tabId === undefined || tabId < 0) return {};
      const colorId = tabColors[String(tabId)];
      if (!colorId) return {};
      const color = KitsuneColors.get(colorId);
      if (!color) return {};

      const lowerHeader = KitsuneColors.HEADER.toLowerCase();
      const headers = (details.requestHeaders || []).filter(
        (header) => String(header.name).toLowerCase() !== lowerHeader
      );
      headers.push({ name: KitsuneColors.HEADER, value: color.header });
      return { requestHeaders: headers };
    },
    { urls: ["<all_urls>"] },
    ["blocking", "requestHeaders"]
  );

  KitsuneBackground.start(api, { onTabColorsChanged, onSettingsChanged, prepareTabContext });
})();
