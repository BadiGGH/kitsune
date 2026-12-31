/*
 * Per-color cookie jars for the Chrome isolation engine.
 * Inspired by SplitSession's per-container jars (MIT licensed).
 * Runs in the Chrome MV3 service worker via importScripts.
 */
(function (root) {
  "use strict";

  const MAX_COOKIES_PER_JAR = 300;
  const MAX_COOKIE_SIZE = 4096;
  const DOMAIN_LABEL = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;
  const COOKIE_NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;

  function isValidDomain(domain) {
    if (typeof domain !== "string") return false;
    if (domain.length < 1 || domain.length > 253) return false;
    const labels = domain.split(".");
    if (labels.length > 127) return false;
    for (const label of labels) {
      if (label.length < 1 || label.length > 63) return false;
      if (!DOMAIN_LABEL.test(label)) return false;
    }
    return true;
  }

  function defaultPath(pathname) {
    if (!pathname || pathname[0] !== "/") return "/";
    const index = pathname.lastIndexOf("/");
    if (index <= 0) return "/";
    return pathname.slice(0, index);
  }

  function pathMatches(cookiePath, requestPath) {
    if (!cookiePath || cookiePath === "/") return true;
    const path = requestPath || "/";
    if (path === cookiePath) return true;
    const prefix = cookiePath.endsWith("/") ? cookiePath : cookiePath + "/";
    return path.startsWith(prefix);
  }

  function domainMatches(cookie, hostname) {
    const host = hostname.toLowerCase();
    if (cookie.hostOnly) return host === cookie.domain;
    return host === cookie.domain || host.endsWith("." + cookie.domain);
  }

  function expired(cookie) {
    return cookie.expirationTime !== null && cookie.expirationTime <= Date.now();
  }

  function parseSetCookie(header, url) {
    if (typeof header !== "string" || !header || header.length > MAX_COOKIE_SIZE) return null;
    if (/[\r\n\x00]/.test(header)) return null;

    let parsedUrl;
    try {
      parsedUrl = new URL(url);
    } catch (_) {
      return null;
    }
    if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") return null;
    const host = parsedUrl.hostname.toLowerCase();
    if (!isValidDomain(host)) return null;

    const semi = header.indexOf(";");
    const pair = (semi === -1 ? header : header.slice(0, semi)).trim();
    const eq = pair.indexOf("=");
    if (eq <= 0) return null;
    const name = pair.slice(0, eq).trim();
    const value = pair.slice(eq + 1).trim();
    if (!COOKIE_NAME.test(name) || /[\x00-\x1f\x7f]/.test(value)) return null;

    let domain = host;
    let hostOnly = true;
    let path = defaultPath(parsedUrl.pathname);
    let secure = false;
    let httpOnly = false;
    let sameSite = "lax";
    let expirationTime = null;

    const attributes = semi === -1 ? [] : header.slice(semi + 1).split(";");
    for (const rawAttribute of attributes) {
      const index = rawAttribute.indexOf("=");
      const attrName = (index === -1 ? rawAttribute : rawAttribute.slice(0, index)).trim().toLowerCase();
      const attrValue = index === -1 ? "" : rawAttribute.slice(index + 1).trim();
      switch (attrName) {
        case "domain": {
          const candidate = attrValue.toLowerCase().replace(/^\./, "");
          if (!candidate || !isValidDomain(candidate)) return null;
          if (!(host === candidate || host.endsWith("." + candidate))) return null;
          domain = candidate;
          hostOnly = false;
          break;
        }
        case "path":
          if (attrValue.startsWith("/")) path = attrValue;
          break;
        case "max-age": {
          const seconds = Number.parseInt(attrValue, 10);
          if (Number.isFinite(seconds)) {
            expirationTime = seconds <= 0 ? 0 : Date.now() + seconds * 1000;
          }
          break;
        }
        case "expires":
          if (expirationTime === null) {
            const time = Date.parse(attrValue);
            if (Number.isFinite(time)) expirationTime = time;
          }
          break;
        case "secure":
          secure = true;
          break;
        case "httponly":
          httpOnly = true;
          break;
        case "samesite":
          if (/^(strict|lax|none)$/i.test(attrValue)) sameSite = attrValue.toLowerCase();
          break;
        default:
          break;
      }
    }

    return { name, value, domain, hostOnly, path, secure, httpOnly, sameSite, expirationTime };
  }

  function sameCookieSlot(a, b) {
    return a.name === b.name && a.domain === b.domain && a.path === b.path;
  }

  function removeCookie(jar, cookie) {
    for (let i = jar.length - 1; i >= 0; i--) {
      if (sameCookieSlot(jar[i], cookie)) jar.splice(i, 1);
    }
  }

  function pruneExpired(jar) {
    const now = Date.now();
    for (let i = jar.length - 1; i >= 0; i--) {
      if (jar[i].expirationTime !== null && jar[i].expirationTime <= now) jar.splice(i, 1);
    }
  }

  function storeCookie(jar, cookie) {
    removeCookie(jar, cookie);
    jar.push(cookie);
    if (jar.length > MAX_COOKIES_PER_JAR) jar.splice(0, jar.length - MAX_COOKIES_PER_JAR);
  }

  function applySetCookies(jar, url, headers) {
    let changed = false;
    for (const header of headers) {
      const cookie = parseSetCookie(header, url);
      if (!cookie) continue;
      if (cookie.expirationTime === 0 || (cookie.expirationTime !== null && cookie.expirationTime <= Date.now())) {
        removeCookie(jar, cookie);
      } else {
        storeCookie(jar, cookie);
      }
      changed = true;
    }
    const before = jar.length;
    pruneExpired(jar);
    return changed || jar.length !== before;
  }

  function applyDocumentCookie(jar, cookieString, url) {
    const cookie = parseSetCookie(cookieString, url);
    if (!cookie) return false;
    cookie.httpOnly = false;
    if (cookie.expirationTime === 0 || (cookie.expirationTime !== null && cookie.expirationTime <= Date.now())) {
      removeCookie(jar, cookie);
      return true;
    }
    storeCookie(jar, cookie);
    return true;
  }

  function cookieHeaderForUrl(jar, url) {
    let parsed;
    try {
      parsed = new URL(url);
    } catch (_) {
      return "";
    }
    const host = parsed.hostname.toLowerCase();
    const secure = parsed.protocol === "https:" || parsed.protocol === "wss:";
    const parts = [];
    for (const cookie of jar) {
      if (expired(cookie)) continue;
      if (cookie.secure && !secure) continue;
      if (!domainMatches(cookie, host)) continue;
      parts.push(`${cookie.name}=${cookie.value}`);
    }
    return parts.join("; ");
  }

  function visibleCookies(jar, hostname, pathname, secure) {
    const out = [];
    for (const cookie of jar) {
      if (cookie.httpOnly || expired(cookie)) continue;
      if (cookie.secure && !secure) continue;
      if (!domainMatches(cookie, hostname)) continue;
      if (!pathMatches(cookie.path, pathname)) continue;
      out.push({
        name: cookie.name,
        value: cookie.value,
        domain: cookie.domain,
        hostOnly: cookie.hostOnly,
        path: cookie.path,
        secure: cookie.secure,
        expirationTime: cookie.expirationTime,
      });
    }
    return out;
  }

  function beaconCookies(jar) {
    const out = [];
    for (const cookie of jar) {
      if (cookie.httpOnly || expired(cookie)) continue;
      out.push({
        name: cookie.name,
        value: cookie.value,
        domain: cookie.domain,
        hostOnly: cookie.hostOnly,
        path: cookie.path,
        secure: cookie.secure,
        expirationTime: cookie.expirationTime,
      });
    }
    return out;
  }

  function sanitizeJars(raw, validColor) {
    const out = {};
    if (!raw || typeof raw !== "object") return out;
    for (const [colorId, list] of Object.entries(raw)) {
      if (!validColor(colorId) || !Array.isArray(list)) continue;
      const jar = [];
      for (const item of list.slice(0, MAX_COOKIES_PER_JAR)) {
        if (!item || typeof item !== "object") continue;
        if (typeof item.name !== "string" || !COOKIE_NAME.test(item.name)) continue;
        if (typeof item.value !== "string" || item.value.length > MAX_COOKIE_SIZE) continue;
        if (typeof item.domain !== "string" || !isValidDomain(item.domain.toLowerCase())) continue;
        const hostOnly = Boolean(item.hostOnly);
        const path = typeof item.path === "string" && item.path.startsWith("/") ? item.path : "/";
        const expirationTime =
          typeof item.expirationTime === "number" && Number.isFinite(item.expirationTime)
            ? item.expirationTime
            : null;
        if (expirationTime !== null && expirationTime <= Date.now()) continue;
        jar.push({
          name: item.name,
          value: item.value,
          domain: item.domain.toLowerCase(),
          hostOnly,
          path,
          secure: Boolean(item.secure),
          httpOnly: Boolean(item.httpOnly),
          sameSite: /^(strict|lax|none)$/.test(item.sameSite) ? item.sameSite : "lax",
          expirationTime,
        });
      }
      if (jar.length > 0) out[colorId] = jar;
    }
    return out;
  }

  root.KitsuneCookies = Object.freeze({
    parseSetCookie,
    applySetCookies,
    applyDocumentCookie,
    cookieHeaderForUrl,
    visibleCookies,
    beaconCookies,
    sanitizeJars,
    domainMatches,
    pathMatches,
    isValidDomain,
  });
})(typeof globalThis !== "undefined" ? globalThis : self);
