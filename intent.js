(function () {
  "use strict";
  var KEY = "evIntentChoiceV1";
  var DISMISSED = "evIntentDismissedAt";
  var DELAY_MS = 12000;
  var SUPPRESS_MS = 30 * 86400000;
  var card = null;
  var cornerOpenBeforePrompt = null;

  function setCornerOpen(cluster, open) {
    if (!cluster) return;
    cluster.classList.toggle("open", open);
    var toggle = cluster.querySelector("#cbToggle");
    if (toggle) {
      toggle.innerHTML = '<span class="cb-ic">' + (open ? "▾" : "🧰") + '</span>';
      toggle.setAttribute("aria-expanded", String(open));
    }
  }

  function read(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, value); } catch (e) {}
  }
  function track(name, intent) {
    try {
      window.dataLayer = window.dataLayer || [];
      window.dataLayer.push({ event: name, ev_intent: intent || "none" });
      if (typeof window.gtag === "function") {
        window.gtag("event", name, { ev_intent: intent || "none" });
      }
    } catch (e) {}
  }
  function close() {
    if (card) card.remove();
    card = null;
    if (cornerOpenBeforePrompt !== null) {
      setCornerOpen(document.getElementById("cornerCluster"), cornerOpenBeforePrompt);
      cornerOpenBeforePrompt = null;
    }
  }
  function choose(intent) {
    write(KEY, intent);
    track("ev_intent_selected", intent);
    close();
    if (intent === "nearby") {
      var search = document.getElementById("q");
      if (search) {
        search.focus();
        search.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    } else if (intent === "long_trip") {
      location.href = "/highway-ev-charging-stations-in-india/";
    } else if (intent === "compare") {
      location.href = "/ev-charging-networks-in-india/";
    } else if (intent === "contribute") {
      var report = document.getElementById("cbReport");
      if (report) report.click();
      else if (typeof window.openFeedback === "function") window.openFeedback();
    }
  }
  function show() {
    if (read(KEY)) return;
    var dismissed = Number(read(DISMISSED) || 0);
    if (dismissed && Date.now() - dismissed < SUPPRESS_MS) return;
    if (document.getElementById("ev-intent-card")) return;

    card = document.createElement("section");
    card.id = "ev-intent-card";
    card.className = "ev-intent-card";
    card.setAttribute("aria-labelledby", "ev-intent-title");
    card.innerHTML =
      '<div class="ev-intent-head"><div><span class="ev-intent-kicker">Make this visit useful</span>' +
      '<h2 id="ev-intent-title">What are you here to do?</h2></div>' +
      '<button type="button" class="ev-intent-close" aria-label="Dismiss">×</button></div>' +
      '<div class="ev-intent-options">' +
      '<button type="button" data-intent="nearby"><span>📍</span><b>Find chargers nearby</b></button>' +
      '<button type="button" data-intent="long_trip"><span>🛣️</span><b>Plan a longer trip</b></button>' +
      '<button type="button" data-intent="compare"><span>⚡</span><b>Compare charging options</b></button>' +
      '<button type="button" data-intent="contribute"><span>➕</span><b>Add or correct a charger</b></button>' +
      '</div><p class="ev-intent-note">Optional. Your choice is saved on this device to make the next visit more useful.</p>';
    var corner = document.getElementById("cornerCluster");
    if (corner) {
      cornerOpenBeforePrompt = corner.classList.contains("open");
      setCornerOpen(corner, false);
    }
    document.body.appendChild(card);

    card.querySelector(".ev-intent-close").addEventListener("click", function () {
      write(DISMISSED, String(Date.now()));
      track("ev_intent_dismissed", "none");
      close();
    });
    card.querySelectorAll("[data-intent]").forEach(function (button) {
      button.addEventListener("click", function () {
        choose(button.getAttribute("data-intent"));
      });
    });
    track("ev_intent_prompt_shown", "none");
  }

  if (location.pathname !== "/" && location.pathname !== "/index.html") return;
  if (read(KEY)) return;
  var dismissed = Number(read(DISMISSED) || 0);
  if (dismissed && Date.now() - dismissed < SUPPRESS_MS) return;
  window.setTimeout(function () {
    if (document.visibilityState === "visible") show();
  }, DELAY_MS);
})();
