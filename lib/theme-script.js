/**
 * The one inline script on every page (pages/_document.tsx): applies the saved light/dark theme
 * before first paint. The enforced Content-Security-Policy allows it by its SHA-256 hash
 * (lib/csp.js), so any change here changes the hash automatically; no other inline script runs.
 */
const THEME_SCRIPT =
  "(function(){try{var dark=localStorage.getItem('theme')==='dark';var root=document.documentElement;root.classList.toggle('dark',dark);var meta=document.querySelector('meta[name=\"theme-color\"]');if(meta)meta.setAttribute('content',dark?'#141517':'#F6F1E8');}catch(e){}})();";

module.exports = { THEME_SCRIPT };
