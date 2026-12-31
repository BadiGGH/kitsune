/*
 * Chrome isolation relay (ISOLATED world).
 * Passes cookie writes from the MAIN-world shim to the background worker and
 * cookie snapshots back to the shim.
 */
(function () {
  "use strict";

  // Isolated-world sync beacon (not blocked by page CSP) passed to the MAIN shim
  // through a short-lived attribute before page scripts run.
  try {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", `http://ctr.localhost/whoami?${Math.random().toString(36).slice(2)}`, false);
    xhr.send();
    if (xhr.responseURL && xhr.responseURL.startsWith("data:")) {
      const answer = JSON.parse(xhr.responseText);
      if (answer && typeof answer.color === "string" && /^[a-z]+$/.test(answer.color)) {
        document.documentElement.setAttribute("data-kitsune-beacon", JSON.stringify(answer));
        setTimeout(() => {
          try {
            document.documentElement.removeAttribute("data-kitsune-beacon");
          } catch (_) {}
        }, 0);
      }
    }
  } catch (_) {
    /* beacon unavailable */
  }

  window.addEventListener("kitsune-cookie-write", (event) => {
    if (typeof event.detail !== "string" || !event.detail || event.detail.length > 4096) return;
    try {
      chrome.runtime.sendMessage({ type: "content-cookie-set", value: event.detail }, () => {
        void chrome.runtime.lastError;
      });
    } catch (_) {
      /* extension context may be gone */
    }
  });

  chrome.runtime.onMessage.addListener((message) => {
    if (!message || message.type !== "kitsune-cookie-snapshot") return;
    try {
      window.dispatchEvent(
        new CustomEvent("kitsune-cookie-snapshot", {
          detail: JSON.stringify({ color: message.color, cookies: message.cookies }),
        })
      );
    } catch (_) {
      /* ignore */
    }
  });
})();
