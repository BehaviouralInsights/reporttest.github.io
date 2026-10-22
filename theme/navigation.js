// Added to every page of both reports by build.mjs.
//
// 1. Jumps to the #section in the URL once the page is decrypted. staticrypt
//    writes the page with document.write, so the browser never does this.
// 2. After following a link to another part of the reports (a post, a comment,
//    a heading in the sidebar), shows a "Back to …" button that returns to
//    where you were reading. The browser's back button does the same: each
//    history entry remembers its scroll position.
(function () {
  var PENDING_KEY = "report-back-link";
  history.scrollRestoration = "manual";

  function targetOf(hash) {
    var id = decodeURIComponent((hash || "").slice(1));
    return id ? document.getElementById(id) : null;
  }

  // smooth: follow the page's own scroll-behavior; otherwise jump straight there.
  function jumpTo(target, smooth) {
    var details = target.closest("details");
    if (details) details.open = true;
    target.scrollIntoView({ behavior: smooth ? "auto" : "instant", block: "start" });
  }

  function setState(changes) {
    try {
      history.replaceState(Object.assign({}, history.state, changes), "");
    } catch (e) {
      // Some browsers rate-limit replaceState; losing one update is harmless.
    }
  }

  function withoutHash(href) {
    return href.split("#")[0];
  }

  // The heading above a point on the page (in page coordinates).
  function headingAbove(y) {
    var found = null;
    var headings = document.querySelectorAll("h1, h2, h3");
    for (var i = 0; i < headings.length; i++) {
      var h = headings[i];
      if (h.closest("header, .hero, .sidebar-toc")) continue;
      if (h.getBoundingClientRect().top + window.scrollY <= y) found = h;
    }
    return found ? found.textContent.replace(/\s+/g, " ").trim() : "the top";
  }

  // What the reader was reading when they clicked a link: the heading above
  // the link, or, for links that stay on screen (sidebar, section bar), above
  // the upper part of the window.
  function readingAt(link) {
    if (link.closest(".sidebar-toc, body > nav, .hero, header")) return headingAbove(window.scrollY + window.innerHeight * 0.3);
    return headingAbove(link.getBoundingClientRect().top + window.scrollY);
  }

  // ---- Where the page opens ------------------------------------------------

  var navigation = performance.getEntriesByType ? performance.getEntriesByType("navigation")[0] : null;
  var returning = navigation && (navigation.type === "back_forward" || navigation.type === "reload");

  // Arrived by following a link from another page of the reports?
  try {
    var pending = JSON.parse(sessionStorage.getItem(PENDING_KEY) || "null");
    sessionStorage.removeItem(PENDING_KEY);
    if (pending && !returning && withoutHash(pending.to) === withoutHash(location.href)) setState({ from: pending.from });
  } catch (e) {}

  function settle() {
    var state = history.state || {};
    if (returning && typeof state.y === "number") {
      window.scrollTo({ top: state.y, behavior: "instant" });
    } else {
      var target = targetOf(location.hash);
      if (target) jumpTo(target, false);
    }
  }
  settle();
  window.addEventListener("load", settle);

  // ---- Remembering the reading position -----------------------------------

  var saveTimer = null;
  window.addEventListener("scroll", function () {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { setState({ y: Math.round(window.scrollY) }); }, 250);
  }, { passive: true });
  window.addEventListener("pagehide", function () { setState({ y: Math.round(window.scrollY) }); });

  // ---- Following links ------------------------------------------------------

  document.addEventListener("click", function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    var link = e.target.closest ? e.target.closest("a[href]") : null;
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    if (link.closest(".back-link")) return;
    var url = new URL(link.href, location.href);
    if (url.origin !== location.origin) return;

    var from = { label: readingAt(link) };
    setState({ y: Math.round(window.scrollY) });

    if (url.pathname === location.pathname && url.search === location.search) {
      var target = targetOf(url.hash);
      if (!target) return;
      e.preventDefault();
      history.pushState({ from: from }, "", url.hash);
      jumpTo(target, true);
      updateButton();
    } else {
      try {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify({ to: url.href, from: from }));
      } catch (err) {}
    }
  });

  window.addEventListener("popstate", function (e) {
    var state = e.state || {};
    if (typeof state.y === "number") {
      window.scrollTo({ top: state.y });
    } else {
      var target = targetOf(location.hash);
      if (target) jumpTo(target, true);
    }
    updateButton();
  });
  window.addEventListener("pageshow", function () { updateButton(); });

  // ---- The "Back to …" button ----------------------------------------------

  var style = document.createElement("style");
  style.textContent =
    ".back-link{position:fixed;right:24px;bottom:24px;z-index:1000;display:flex;max-width:min(440px,calc(100vw - 32px));" +
    "background:#0000FF;color:#fff;border-radius:999px;box-shadow:0 4px 16px rgba(0,0,0,.2);" +
    "font:600 14px/1.3 'Inter',-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif}" +
    ".back-link[hidden]{display:none}" +
    ".back-link button{background:none;border:0;color:inherit;font:inherit;cursor:pointer;margin:0}" +
    ".back-link .back-link-go{padding:12px 6px 12px 18px;text-align:left;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}" +
    ".back-link .back-link-go:hover{text-decoration:underline}" +
    ".back-link .back-link-close{padding:0 16px 0 10px;font-size:18px;opacity:.75}" +
    ".back-link .back-link-close:hover{opacity:1}" +
    ".back-link button:focus-visible{outline:2px solid #fff;outline-offset:-3px;border-radius:999px}" +
    "@media(max-width:720px){.back-link{left:16px;right:16px;bottom:16px;max-width:none}.back-link .back-link-go{flex:1}}" +
    "@media print{.back-link{display:none!important}}";
  document.head.appendChild(style);

  var bar = document.createElement("div");
  bar.className = "back-link";
  bar.hidden = true;
  bar.innerHTML =
    '<button type="button" class="back-link-go"></button>' +
    '<button type="button" class="back-link-close" aria-label="Hide the back button">×</button>';
  document.body.appendChild(bar);
  var go = bar.querySelector(".back-link-go");

  go.addEventListener("click", function () {
    setState({ y: Math.round(window.scrollY) });
    history.back();
  });
  bar.querySelector(".back-link-close").addEventListener("click", function () {
    setState({ from: null });
    updateButton();
  });

  function updateButton() {
    var from = history.state && history.state.from;
    bar.hidden = !from;
    if (from) {
      go.textContent = "← Back to " + from.label;
      go.title = "Back to " + from.label;
    }
  }
  updateButton();
})();
