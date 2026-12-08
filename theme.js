// Light or dark. "Auto" follows the device; "Light" and "Dark" hold in this browser whatever the device says.
// Loaded in the head, so the choice is in place before the page is drawn.
(function () {
  "use strict";
  var KEY = "desk.theme";
  var ORDER = ["auto", "light", "dark"];
  var LABEL = { auto: "Auto", light: "Light", dark: "Dark" };
  var BAR = { light: "#f6f5f1", dark: "#161614" };

  function read() {
    try {
      var v = localStorage.getItem(KEY);
      return ORDER.indexOf(v) === -1 ? "auto" : v;
    } catch (_) { return "auto"; }
  }

  function apply(theme) {
    var root = document.documentElement;
    if (theme === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", theme);
    // The colour of the browser's own bar: the two tags follow the device on Auto and say the same thing otherwise.
    var tags = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < tags.length; i++) {
      var forDark = /dark/.test(tags[i].getAttribute("media") || "");
      tags[i].setAttribute("content", theme === "auto" ? (forDark ? BAR.dark : BAR.light) : BAR[theme]);
    }
    var b = document.getElementById("theme");
    if (b) {
      b.textContent = "Theme: " + LABEL[theme];
      b.setAttribute("aria-label", "Theme: " + LABEL[theme] + ". Change to " + LABEL[ORDER[(ORDER.indexOf(theme) + 1) % 3]] + ".");
    }
  }

  var current = read();
  apply(current);

  function start() {
    apply(current);
    var b = document.getElementById("theme");
    if (!b) return;
    b.addEventListener("click", function () {
      current = ORDER[(ORDER.indexOf(current) + 1) % 3];
      try { localStorage.setItem(KEY, current); } catch (_) { /* private mode: holds until the page is closed */ }
      apply(current);
    });
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
