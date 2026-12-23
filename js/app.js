(() => {
  const tombol = document.getElementById('masuk');
  const info = document.getElementById('info');
  const siap = /^https:\/\/script\.google\.com\/.+\/exec$/.test(GAS_URL);

  if (siap) tombol.href = GAS_URL + '?masuk=1';

  tombol.addEventListener('click', (e) => {
    if (!siap) {
      e.preventDefault();
      info.textContent = 'URL aplikasi belum diisi di js/config.js.';
      return;
    }
    info.textContent = 'Membuka aplikasi...';
  });

  // Pemasangan sebagai aplikasi di layar utama
  const pasang = document.getElementById('pasang');
  let tawaran = null;

  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js');

  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    tawaran = e;
    pasang.hidden = false;
  });

  pasang.addEventListener('click', () => {
    tawaran.prompt();
    tawaran = null;
    pasang.hidden = true;
  });

  // Hapus tulisan "Membuka aplikasi" saat kembali dengan tombol Back.
  window.addEventListener('pageshow', () => { info.textContent = ''; });
})();
