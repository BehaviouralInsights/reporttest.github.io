// Highlights the sidebar entry for the section being read. Same behaviour as
// the journey report's sidebar; build.mjs inlines this into the TikTok report.
(function () {
  var sidebar = document.querySelector(".sidebar-toc");
  if (!sidebar) return;
  var links = Array.from(sidebar.querySelectorAll('a[href^="#"]'));
  var idToLink = {};
  var headings = [];
  links.forEach(function (a) {
    var id = a.getAttribute("href").slice(1);
    var el = document.getElementById(id);
    if (el) {
      idToLink[id] = a;
      headings.push(el);
    }
  });
  if (!headings.length) return;

  var current = null;
  function update() {
    var pos = window.scrollY + 100; // px from top of viewport considered "current"
    var active = null;
    for (var i = 0; i < headings.length; i++) {
      if (headings[i].getBoundingClientRect().top + window.scrollY <= pos) active = headings[i];
      else break;
    }
    var link = active ? idToLink[active.id] : null;
    if (link === current) return;
    if (current) current.classList.remove("active");
    if (link) link.classList.add("active");
    current = link;
  }

  var ticking = false;
  function onScroll() {
    if (ticking) return;
    ticking = true;
    window.requestAnimationFrame(function () {
      update();
      ticking = false;
    });
  }
  window.addEventListener("scroll", onScroll, { passive: true });
  window.addEventListener("resize", onScroll);
  window.addEventListener("load", onScroll);
  update();
  // Again once the page has jumped to a #section in the URL (see navigation.js),
  // which happens while the decrypted page is still being written.
  setTimeout(update, 0);
})();
