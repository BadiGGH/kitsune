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

  KitsuneBackground.start(api, { onTabColorsChanged, onSettingsChanged });
})();
