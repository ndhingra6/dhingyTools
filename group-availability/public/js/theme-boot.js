// Applies light or dark before the page paints (a separate file so the
// server's Content-Security-Policy can forbid inline scripts).
(function () {
  var root = document.documentElement;
  var mq = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    var mode = 'auto';
    try { mode = localStorage.getItem('group-avail:mode') || 'auto'; } catch (e) { /* blocked */ }
    root.setAttribute('data-theme', mode === 'dark' || (mode === 'auto' && mq.matches) ? 'dark' : 'light');
  }
  apply();
  window.gaApplyTheme = apply;
  mq.addEventListener('change', apply);
})();
