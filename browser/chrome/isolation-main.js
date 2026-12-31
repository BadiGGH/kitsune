/*
 * Chrome per-color isolation shim (MAIN world, document_start, every frame).
 *
 * Inspired by SplitSession's isolation model (MIT licensed). The DNR beacon
 * returns this tab's color and visible cookie snapshot synchronously, then this
 * script namespaces Web Storage, document.cookie, IndexedDB, Cache Storage and
 * BroadcastChannel per color before page scripts run.
 */
(function () {
  "use strict";

  const BEACON = "http://ctr.localhost/whoami";
  const MAX_COOKIE = 4096;
  const COOKIE_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
  const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

  function askBeacon() {
    try {
      const xhr = new XMLHttpRequest();
      xhr.open("GET", `${BEACON}?${Math.random().toString(36).slice(2)}`, false);
      xhr.send();
      if (!xhr.responseURL || !xhr.responseURL.startsWith("data:")) return null;
      const parsed = JSON.parse(xhr.responseText);
      return parsed && typeof parsed === "object" ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  let answer = null;
  try {
    const root = document.documentElement;
    const raw = root && root.getAttribute("data-kitsune-beacon");
    if (raw) {
      root.removeAttribute("data-kitsune-beacon");
      answer = JSON.parse(raw);
    }
  } catch (_) {
    answer = null;
  }
  if (!answer) answer = askBeacon();
  if (!answer || typeof answer.color !== "string" || !/^[a-z]+$/.test(answer.color)) return;

  const colorId = answer.color;
  const ns = `__kitsune:${colorId}:`;
  const toRaw = (key) => ns + String(key);
  const owns = (key) => typeof key === "string" && key.startsWith(ns);
  const fromRaw = (key) => key.slice(ns.length);
  let cookieCache = Array.isArray(answer.cookies) ? answer.cookies.slice() : [];

  /* ---------- helpers ---------- */

  function isValidDomain(domain) {
    if (typeof domain !== "string" || !domain || domain.length > 253) return false;
    return domain.split(".").every((label) => label.length > 0 && label.length <= 63 && DOMAIN_LABEL.test(label));
  }

  function defaultPath(pathname) {
    if (!pathname || pathname[0] !== "/") return "/";
    const index = pathname.lastIndexOf("/");
    return index <= 0 ? "/" : pathname.slice(0, index);
  }

  function domainMatches(cookie, hostname) {
    const host = hostname.toLowerCase();
    if (cookie.hostOnly) return host === cookie.domain;
    return host === cookie.domain || host.endsWith("." + cookie.domain);
  }

  function pathMatches(cookiePath, pathname) {
    if (!cookiePath || cookiePath === "/") return true;
    const path = pathname || "/";
    if (path === cookiePath) return true;
    return path.startsWith(cookiePath.endsWith("/") ? cookiePath : cookiePath + "/");
  }

  function isExpired(cookie) {
    return cookie.expirationTime !== null && cookie.expirationTime <= Date.now();
  }

  function parseCookie(input, url) {
    if (typeof input !== "string" || !input || input.length > MAX_COOKIE) return null;
    if (/[\r\n\x00]/.test(input)) return null;

    let parsed;
    try {
      parsed = new URL(url);
    } catch (_) {
      return null;
    }
    const host = parsed.hostname.toLowerCase();
    if (!isValidDomain(host)) return null;

    const semi = input.indexOf(";");
    const pair = (semi === -1 ? input : input.slice(0, semi)).trim();
    const eq = pair.indexOf("=");
    if (eq <= 0) return null;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!COOKIE_NAME.test(name) || /[\x00-\x1f\x7f]/.test(value)) return null;

    let domain = host;
    let hostOnly = true;
    let path = defaultPath(parsed.pathname);
    let secure = false;
    let expirationTime = null;

    const attrs = semi === -1 ? [] : input.slice(semi + 1).split(";");
    for (const raw of attrs) {
      const idx = raw.indexOf("=");
      const attr = (idx === -1 ? raw : raw.slice(0, idx)).trim().toLowerCase();
      const val = idx === -1 ? "" : raw.slice(idx + 1).trim();
      if (attr === "domain") {
        const candidate = val.toLowerCase().replace(/^\./, "");
        if (!candidate || !isValidDomain(candidate)) return null;
        if (!(host === candidate || host.endsWith("." + candidate))) return null;
        domain = candidate;
        hostOnly = false;
      } else if (attr === "path") {
        if (val.startsWith("/")) path = val;
      } else if (attr === "max-age") {
        const seconds = Number.parseInt(val, 10);
        if (Number.isFinite(seconds)) expirationTime = seconds <= 0 ? 0 : Date.now() + seconds * 1000;
      } else if (attr === "expires") {
        if (expirationTime === null) {
          const time = Date.parse(val);
          if (Number.isFinite(time)) expirationTime = time;
        }
      } else if (attr === "secure") {
        secure = true;
      }
    }

    return { name, value, domain, hostOnly, path, secure, httpOnly: false, expirationTime };
  }

  function removeSlot(cookies, cookie) {
    for (let i = cookies.length - 1; i >= 0; i--) {
      const item = cookies[i];
      if (item.name === cookie.name && item.domain === cookie.domain && item.path === cookie.path) {
        cookies.splice(i, 1);
      }
    }
  }

  function writeCookieLocally(cookie) {
    removeSlot(cookieCache, cookie);
    if (cookie.expirationTime === 0 || (cookie.expirationTime !== null && cookie.expirationTime <= Date.now())) {
      return;
    }
    cookieCache.push(cookie);
    if (cookieCache.length > 300) cookieCache.splice(0, cookieCache.length - 300);
  }

  function visibleCookiesForLocation() {
    const host = location.hostname.toLowerCase();
    const path = location.pathname;
    const secure = location.protocol === "https:";
    const parts = [];
    for (const cookie of cookieCache) {
      if (cookie.httpOnly || isExpired(cookie)) continue;
      if (cookie.secure && !secure) continue;
      if (!domainMatches(cookie, host)) continue;
      if (!pathMatches(cookie.path, path)) continue;
      parts.push(`${cookie.name}=${cookie.value}`);
    }
    return parts.join("; ");
  }

  /* ---------- document.cookie ---------- */

  try {
    Object.defineProperty(Document.prototype, "cookie", {
      configurable: true,
      enumerable: true,
      get() {
        try {
          if (this !== document || !this.defaultView) return "";
          return visibleCookiesForLocation();
        } catch (_) {
          return "";
        }
      },
      set(value) {
        try {
          if (this !== document) return;
          const text = String(value);
          const cookie = parseCookie(text, location.href);
          if (!cookie) return;
          writeCookieLocally(cookie);
          window.dispatchEvent(new CustomEvent("kitsune-cookie-write", { detail: text }));
        } catch (_) {
          /* ignore invalid writes */
        }
      },
    });
  } catch (_) {
    /* ignore */
  }

  window.addEventListener("kitsune-cookie-snapshot", (event) => {
    try {
      if (typeof event.detail !== "string") return;
      const payload = JSON.parse(event.detail);
      if (payload && payload.color === colorId && Array.isArray(payload.cookies)) {
        cookieCache = payload.cookies.slice();
      }
    } catch (_) {
      /* ignore */
    }
  });

  /* ---------- localStorage / sessionStorage ---------- */

  let realLocal = null;
  let realSession = null;
  try {
    realLocal = window.localStorage;
    realSession = window.sessionStorage;
  } catch (_) {
    /* opaque origin */
  }

  if (realLocal && realSession && window.Storage && window.Storage.prototype) {
    try {
      const SP = window.Storage.prototype;
      const nativeGetItem = SP.getItem;
      const nativeSetItem = SP.setItem;
      const nativeRemoveItem = SP.removeItem;
      const nativeKey = SP.key;
      const nativeClear = SP.clear;
      const nativeLength = Object.getOwnPropertyDescriptor(SP, "length").get;
      const views = new WeakMap();

      const rawKeys = (real) => {
        const keys = [];
        const length = nativeLength.call(real);
        for (let i = 0; i < length; i++) {
          const key = nativeKey.call(real, i);
          if (key !== null) keys.push(key);
        }
        return keys;
      };
      const visibleKeys = (real) => rawKeys(real).filter(owns).map(fromRaw);

      const define = (name, fn) => {
        Object.defineProperty(SP, name, { configurable: true, writable: true, value: fn });
      };

      define("getItem", function (key) {
        const view = views.get(this);
        if (!view) return nativeGetItem.apply(this, arguments);
        return nativeGetItem.call(view.real, toRaw(arguments[0]));
      });
      define("setItem", function (key, value) {
        const view = views.get(this);
        if (!view) return nativeSetItem.apply(this, arguments);
        return nativeSetItem.call(view.real, toRaw(arguments[0]), String(arguments[1]));
      });
      define("removeItem", function (key) {
        const view = views.get(this);
        if (!view) return nativeRemoveItem.apply(this, arguments);
        return nativeRemoveItem.call(view.real, toRaw(arguments[0]));
      });
      define("key", function (index) {
        const view = views.get(this);
        if (!view) return nativeKey.apply(this, arguments);
        const keys = visibleKeys(view.real);
        const position = Number(arguments[0]) >>> 0;
        return position < keys.length ? keys[position] : null;
      });
      define("clear", function () {
        const view = views.get(this);
        if (!view) return nativeClear.apply(this, arguments);
        for (const raw of rawKeys(view.real)) {
          if (owns(raw)) nativeRemoveItem.call(view.real, raw);
        }
        return undefined;
      });
      Object.defineProperty(SP, "length", {
        configurable: true,
        get() {
          const view = views.get(this);
          if (!view) return nativeLength.call(this);
          return visibleKeys(view.real).length;
        },
      });

      const makeView = (real) => {
        const view = new Proxy(real, {
          get(_target, prop) {
            if (typeof prop === "symbol" || prop in SP) return Reflect.get(SP, prop, view);
            const value = nativeGetItem.call(real, toRaw(prop));
            return value === null ? undefined : value;
          },
          set(_target, prop, value) {
            if (typeof prop === "symbol" || prop in SP) return true;
            nativeSetItem.call(real, toRaw(prop), String(value));
            return true;
          },
          deleteProperty(_target, prop) {
            if (typeof prop === "symbol") return true;
            nativeRemoveItem.call(real, toRaw(prop));
            return true;
          },
          has(_target, prop) {
            if (typeof prop === "symbol" || prop in SP) return prop in SP;
            return nativeGetItem.call(real, toRaw(prop)) !== null;
          },
          ownKeys() {
            return visibleKeys(real);
          },
          getOwnPropertyDescriptor(_target, prop) {
            if (typeof prop === "symbol") return undefined;
            const value = nativeGetItem.call(real, toRaw(prop));
            if (value === null) return undefined;
            return { value, writable: true, enumerable: true, configurable: true };
          },
          defineProperty(_target, prop, descriptor) {
            if (typeof prop === "symbol" || !("value" in descriptor)) return false;
            nativeSetItem.call(real, toRaw(prop), String(descriptor.value));
            return true;
          },
          getPrototypeOf: () => SP,
          setPrototypeOf: () => false,
          preventExtensions: () => false,
          isExtensible: () => true,
        });
        views.set(view, { real });
        return view;
      };

      for (const [key, real] of [
        ["localStorage", realLocal],
        ["sessionStorage", realSession],
      ]) {
        let cachedView = null;
        Object.defineProperty(window, key, {
          configurable: true,
          enumerable: true,
          get() {
            if (!cachedView) cachedView = makeView(real);
            return cachedView;
          },
        });
      }
    } catch (_) {
      /* ignore storage patch failures */
    }
  }

  /* ---------- IndexedDB / Cache Storage / BroadcastChannel ---------- */

  try {
    const F = window.IDBFactory && window.IDBFactory.prototype;
    if (F) {
      const rename = (original) =>
        function (name) {
          const args = Array.prototype.slice.call(arguments);
          args[0] = toRaw(String(name));
          return original.apply(this, args);
        };
      const open = F.open;
      const remove = F.deleteDatabase;
      Object.defineProperty(F, "open", { configurable: true, writable: true, value: rename(open) });
      Object.defineProperty(F, "deleteDatabase", { configurable: true, writable: true, value: rename(remove) });
      if (typeof F.databases === "function") {
        const databases = F.databases;
        Object.defineProperty(F, "databases", {
          configurable: true,
          writable: true,
          value: function () {
            return databases.apply(this, arguments).then((list) =>
              list
                .filter((item) => typeof item.name === "string" && item.name.startsWith(ns))
                .map((item) => ({ name: item.name.slice(ns.length), version: item.version }))
            );
          },
        });
      }
      const DB = window.IDBDatabase && window.IDBDatabase.prototype;
      if (DB) {
        const desc = Object.getOwnPropertyDescriptor(DB, "name");
        if (desc && desc.get) {
          const getName = desc.get;
          Object.defineProperty(DB, "name", {
            configurable: true,
            get() {
              const value = getName.call(this);
              return value.startsWith(ns) ? value.slice(ns.length) : value;
            },
          });
        }
      }
    }
  } catch (_) {
    /* ignore */
  }

  try {
    const C = window.CacheStorage && window.CacheStorage.prototype;
    if (C) {
      const nativeOpen = C.open;
      const nativeKeys = C.keys;
      const wrapName = (name) => function (arg) {
        const args = Array.prototype.slice.call(arguments);
        args[0] = toRaw(String(arg));
        return name.apply(this, args);
      };
      for (const method of ["open", "has", "delete"]) {
        if (typeof C[method] === "function") {
          const original = C[method];
          Object.defineProperty(C, method, { configurable: true, writable: true, value: wrapName(original) });
        }
      }
      if (typeof nativeKeys === "function") {
        Object.defineProperty(C, "keys", {
          configurable: true,
          writable: true,
          value: function () {
            return nativeKeys.apply(this, arguments).then((names) =>
              names.filter((name) => name.startsWith(ns)).map((name) => name.slice(ns.length))
            );
          },
        });
      }
      if (typeof C.match === "function") {
        const match = C.match;
        Object.defineProperty(C, "match", {
          configurable: true,
          writable: true,
          value: function (request, options) {
            if (options && options.cacheName !== undefined) {
              return match.call(this, request, { ...options, cacheName: toRaw(String(options.cacheName)) });
            }
            const storage = this;
            return (async () => {
              if (typeof nativeKeys !== "function" || typeof nativeOpen !== "function") return undefined;
              const names = await nativeKeys.call(storage);
              for (const raw of names) {
                if (!raw.startsWith(ns)) continue;
                const cache = await nativeOpen.call(storage, raw);
                const hit = await cache.match(request, options);
                if (hit) return hit;
              }
              return undefined;
            })();
          },
        });
      }
    }
  } catch (_) {
    /* ignore */
  }

  try {
    const Native = window.BroadcastChannel;
    if (typeof Native === "function") {
      const Wrapped = new Proxy(Native, {
        construct(target, args, newTarget) {
          if (args.length < 1) return Reflect.construct(target, args, newTarget === Wrapped ? target : newTarget);
          return Reflect.construct(
            target,
            [toRaw(String(args[0])), ...args.slice(1)],
            newTarget === Wrapped ? target : newTarget
          );
        },
      });
      Object.defineProperty(window, "BroadcastChannel", { configurable: true, writable: true, value: Wrapped });
      const desc = Object.getOwnPropertyDescriptor(Native.prototype, "name");
      if (desc && desc.get) {
        const getName = desc.get;
        Object.defineProperty(Native.prototype, "name", {
          configurable: true,
          get() {
            const value = getName.call(this);
            return value.startsWith(ns) ? value.slice(ns.length) : value;
          },
        });
      }
    }
  } catch (_) {
    /* ignore */
  }

  /* ---------- workers ---------- */

  try {
    const sw = navigator.serviceWorker;
    if (sw && sw.controller) {
      const flag = "__kitsune_sw_recovery";
      if (!sessionStorage.getItem(flag)) {
        sessionStorage.setItem(flag, "1");
        sw.getRegistrations()
          .then((regs) => Promise.all(regs.map((reg) => reg.unregister())))
          .finally(() => location.reload());
      }
    }
  } catch (_) {
    /* ignore */
  }

  try {
    const container = window.ServiceWorkerContainer && window.ServiceWorkerContainer.prototype;
    if (container && typeof container.register === "function") {
      Object.defineProperty(container, "register", {
        configurable: true,
        writable: true,
        value: function () {
          return Promise.reject(new DOMException("Service workers are disabled in Kitsune containers", "SecurityError"));
        },
      });
    }
    if ("SharedWorker" in window) {
      Object.defineProperty(window, "SharedWorker", { configurable: true, writable: true, value: undefined });
    }
  } catch (_) {
    /* ignore */
  }
})();
