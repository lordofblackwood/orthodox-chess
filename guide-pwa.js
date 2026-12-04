// The guide and the clock keep independent workers, caches, and app identities.
(() => {
  'use strict';
  const prefix = 'ne-orthodox-chess.2026.v1.';
  function read(key) {
    try {
      const record = JSON.parse(localStorage.getItem(prefix + key));
      if (record?.value && Number.isFinite(record.savedAt)) return record;
    } catch { /* Private browsing and storage eviction can make the copy unavailable. */ }
    return null;
  }
  function save(key, value, savedAt) {
    try { localStorage.setItem(prefix + key, JSON.stringify({value, savedAt})); }
    catch { /* The live guide still works when storage is full or disabled. */ }
  }
  function time(stamp) {
    return new Date(stamp).toLocaleString('en-US', {
      month:'short', day:'numeric', hour:'numeric', minute:'2-digit', timeZone:'America/New_York'
    }) + ' ET';
  }
  window.GuideOffline = {read, save, time};
  const installButton = document.getElementById('install-app');
  window.addEventListener('beforeinstallprompt', event => {
    event.preventDefault();
    installButton.hidden = false;
    installButton.onclick = async () => {
      installButton.hidden = true;
      await event.prompt();
    };
  });
  window.addEventListener('appinstalled', () => { document.getElementById('install-guide').hidden = true; });
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js', {updateViaCache:'none'}).catch(error => {
      console.warn('Offline guide unavailable.', error.message);
    });
  }
})();
