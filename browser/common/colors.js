/*
 * Shared palette, proxy validation and constants for the Kitsune browser
 * extension. Loaded as a classic script in the popup, the Firefox background
 * page and (via importScripts) the Chrome MV3 service worker.
 */
(function (root) {
  "use strict";

  const HEADER = "X-Kitsune-Color";
  const GROUP_TITLE = "Kitsune";
  const LEGACY_GROUP_TITLES = Object.freeze(["PwnFox"]);
  const TAB_COLORS_KEY = "tabColors";
  const SETTINGS_KEY = "settings";
  const GITHUB_REPO = "BadiGGH/kitsune";

  const MAX_PROXIES = 50;
  const MAX_PROXY_NAME = 48;
  const MAX_HOST_LENGTH = 253;
  const MAX_ID_LENGTH = 64;
  const ID_PATTERN = /^[A-Za-z0-9_-]+$/;
  const LABEL_PATTERN = /^[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?$/;

  /*
   * `header` is the value sent in X-Kitsune-Color.
   * `group` is the tab group color accepted by both Chrome and Firefox.
   */
  const PALETTE = Object.freeze(
    [
      { id: "red", label: "Red", hex: "#ef5a63", group: "red", header: "red", burp: "RED", container: "red" },
      { id: "orange", label: "Orange", hex: "#ff9f43", group: "orange", header: "orange", burp: "ORANGE", container: "orange" },
      { id: "yellow", label: "Yellow", hex: "#f2cc4d", group: "yellow", header: "yellow", burp: "YELLOW", container: "yellow" },
      { id: "green", label: "Green", hex: "#45c486", group: "green", header: "green", burp: "GREEN", container: "green" },
      { id: "cyan", label: "Cyan", hex: "#3bc9d4", group: "cyan", header: "cyan", burp: "CYAN", container: "turquoise" },
      { id: "blue", label: "Blue", hex: "#5b8def", group: "blue", header: "blue", burp: "BLUE", container: "blue" },
      { id: "pink", label: "Pink", hex: "#f472b6", group: "pink", header: "pink", burp: "PINK", container: "pink" },
      { id: "purple", label: "Purple", hex: "#a78bfa", group: "purple", header: "magenta", burp: "MAGENTA", container: "purple" },
      { id: "gray", label: "Gray", hex: "#9aa3b2", group: "grey", header: "gray", burp: "GRAY", container: "toolbar" },
    ].map((color) => Object.freeze(color))
  );

  const BY_ID = Object.create(null);
  const BY_GROUP = Object.create(null);
  for (const color of PALETTE) {
    BY_ID[color.id] = color;
    BY_GROUP[color.group] = color;
  }

  const DEFAULT_PROXY = Object.freeze({
    id: "default-burp",
    name: "Burp",
    host: "127.0.0.1",
    port: 8080,
  });

  const DEFAULT_SETTINGS = Object.freeze({
    proxyEnabled: false,
    proxies: Object.freeze([DEFAULT_PROXY]),
    activeProxyId: DEFAULT_PROXY.id,
  });

  /* ---------- validation helpers (shared by popup + background) ---------- */

  function parsePort(value) {
    if (typeof value === "number") {
      return Number.isInteger(value) && value >= 1 && value <= 65535 ? value : null;
    }
    if (typeof value !== "string") return null;
    const trimmed = value.trim();
    if (!/^\d{1,5}$/.test(trimmed)) return null;
    const port = Number(trimmed);
    return Number.isInteger(port) && port >= 1 && port <= 65535 ? port : null;
  }

  function cleanProxyName(value) {
    if (typeof value !== "string") return "";
    const name = value.trim().replace(/\s+/g, " ");
    if (!name || name.length > MAX_PROXY_NAME) return "";
    if (/[\u0000-\u001f\u007f]/.test(name)) return "";
    return name;
  }

  function isValidHost(value) {
    if (typeof value !== "string") return false;
    const host = value.trim();
    if (host.length < 1 || host.length > MAX_HOST_LENGTH) return false;
    const labels = host.split(".");
    if (labels.length > 127) return false;
    for (const label of labels) {
      if (label.length < 1 || label.length > 63) return false;
      if (!LABEL_PATTERN.test(label)) return false;
    }
    return true;
  }

  function cleanProxyFields(raw) {
    if (!raw || typeof raw !== "object") return null;
    const name = cleanProxyName(raw.name);
    const host = typeof raw.host === "string" ? raw.host.trim().toLowerCase() : "";
    const port = parsePort(raw.port);
    if (!name || !isValidHost(host) || port === null) return null;
    return { name, host, port };
  }

  function validateProxyInput(raw) {
    const name = cleanProxyName(raw && raw.name);
    if (!name) {
      return { error: `Name is required (max ${MAX_PROXY_NAME} characters).`, value: null };
    }
    const host = raw && typeof raw.host === "string" ? raw.host.trim().toLowerCase() : "";
    if (!host) {
      return { error: "Host is required (e.g. 127.0.0.1).", value: null };
    }
    if (!isValidHost(host)) {
      return { error: "Host must be a hostname or IPv4 address, like 127.0.0.1.", value: null };
    }
    const port = parsePort(raw && raw.port);
    if (port === null) {
      return { error: "Port must be a number between 1 and 65535.", value: null };
    }
    return { error: null, value: { name, host, port } };
  }

  function isValidProxyId(value) {
    return (
      typeof value === "string" &&
      value.length >= 1 &&
      value.length <= MAX_ID_LENGTH &&
      ID_PATTERN.test(value)
    );
  }

  function getActiveProxy(settings) {
    if (!settings || !Array.isArray(settings.proxies)) return null;
    if (typeof settings.activeProxyId !== "string") return null;
    return settings.proxies.find((proxy) => proxy && proxy.id === settings.activeProxyId) || null;
  }

  root.KitsuneColors = Object.freeze({
    HEADER,
    GROUP_TITLE,
    LEGACY_GROUP_TITLES,
    TAB_COLORS_KEY,
    SETTINGS_KEY,
    GITHUB_REPO,
    MAX_PROXIES,
    MAX_PROXY_NAME,
    PALETTE,
    DEFAULT_PROXY,
    DEFAULT_SETTINGS,
    parsePort,
    cleanProxyName,
    isValidHost,
    cleanProxyFields,
    validateProxyInput,
    isValidProxyId,
    getActiveProxy,
    get(id) {
      return Object.prototype.hasOwnProperty.call(BY_ID, id) ? BY_ID[id] : null;
    },
    isValid(id) {
      return Object.prototype.hasOwnProperty.call(BY_ID, id);
    },
    fromGroupColor(groupColor) {
      return Object.prototype.hasOwnProperty.call(BY_GROUP, groupColor) ? BY_GROUP[groupColor] : null;
    },
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
