// Decides, before the first paint, whether "/" shows the landing page or the
// app. It sets data-start="landing" or "app" on <html> (an attribute, since
// the app already styles a class named "app"); index.html and
// src/landing/landing.css read it, and src/app/main.tsx waits while it says
// landing. A plain blocking script, not inline, because the page's security
// policy refuses inline scripts.
//
// "/" is the landing page and "/app/" is the app, the same file at both
// (vite.config.ts copies it). These open the app at "/" too: the desktop and
// Android apps, an installed web app, links with a hash or query (pages,
// shared pages, workspace invites, sign-in returns), and the dev server, so
// the checks open the app. "?app" is the app's older address. "?landing" shows
// the landing page where "/" would not, in an installed web app.
(function () {
  var root = document.documentElement;
  var search = location.search;
  var host = location.hostname;
  // Neither has a file at /app/ to come back to.
  var local = "__TAURI_INTERNALS__" in window || host === "tauri.localhost" || host === "localhost" || host === "127.0.0.1";

  function startsTheApp() {
    if (search === "?landing") return false;
    if (local || location.hash || search || /^\/app\/?$/.test(location.pathname)) return true;
    return window.matchMedia("(display-mode: standalone)").matches || !!navigator.standalone;
  }

  var app = startsTheApp();
  root.dataset.start = app ? "app" : "landing";

  // On the web the app moves to its own address. At "/", a reload with no page
  // open would show the landing page.
  var path = app && !local ? "/app/" : location.pathname;
  var query = search === "?landing" || search === "?app" ? "" : search;
  if (path !== location.pathname || query !== search) history.replaceState(null, "", path + query + location.hash);
})();
