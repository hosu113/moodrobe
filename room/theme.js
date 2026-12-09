// Apply the stored appearance before the stylesheet paints the first frame.
(() => {
  const key = 'moodrobe.appearance';
  function apply(value) {
    const theme = value === 'light' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]').content = theme === 'light' ? '#f8f7f4' : '#111110';
    const radio = document.querySelector('input[name="appearance"][value="' + theme + '"]');
    if (radio) radio.checked = true;
  }
  try { apply(localStorage.getItem(key)); } catch { apply('dark'); }
  document.addEventListener('change', event => {
    if (!event.target.matches('#drawer input[name="appearance"]')) return;
    apply(event.target.value);
    try { localStorage.setItem(key, event.target.value); } catch {}
  });
  window.addEventListener('moodrobe-theme', event => {
    apply(event.detail);
    try { localStorage.setItem(key, event.detail); } catch {}
  });
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(event.newValue);
  });
})();
