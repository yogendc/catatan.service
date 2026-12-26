(() => {
  'use strict';

  const JENIS_PERAWATAN = ['Oli mesin', 'Filter oli', 'Oli gardan', 'Oli matic', 'Oli transmisi', 'Filter solar', 'Filter bensin',
    'Filter udara', 'Filter AC', 'Minyak rem', 'Kampas rem depan', 'Kampas rem belakang', 'Coolant', 'Van belt', 'Aki', 'Ban', 'Busi', 'Tune up EGR', 'Rantai & gir'];
  const JENIS_BBM = ['Bio Solar', 'BP Diesel', 'Shell Diesel', 'Dexlite', 'Pertamina Dex', 'Pertalite', 'Pertamax'];
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  // Naikkan VERSI bersama versi.json setiap ada pembaruan. VERSI_SERVER adalah versi Kode.gs terendah yang dibutuhkan.
  const VERSI = '2.1';
  const TANGGAL_VERSI = '2026-12-26';
  const VERSI_SERVER = '2.0';
  const JENIS_SURAT = {
    PAJAK: { nama: 'Pajak tahunan', ikon: 'bi-receipt', tahun: 1, selesai: 'Sudah dibayar, maju 1 tahun', petunjuk: 'Tanggalnya ada di STNK.' },
    PLAT: { nama: 'Ganti plat nomor', ikon: 'bi-123', tahun: 5, selesai: 'Sudah diganti, maju 5 tahun', petunjuk: 'Bulan dan tahunnya tertulis di bawah plat nomor.' },
    SIM_MOBIL: { nama: 'SIM mobil', ikon: 'bi-person-vcard', tahun: 5, selesai: 'Sudah diperpanjang, 5 tahun dari hari ini', petunjuk: 'Perpanjang sebelum tanggal ini. SIM yang lewat masa berlaku umumnya harus dibuat baru.' },
    SIM_MOTOR: { nama: 'SIM motor', ikon: 'bi-person-vcard', tahun: 5, selesai: 'Sudah diperpanjang, 5 tahun dari hari ini', petunjuk: 'Perpanjang sebelum tanggal ini. SIM yang lewat masa berlaku umumnya harus dibuat baru.' }
  };
  const LABEL_STATUS = { lewat: 'Lewat', segera: 'Segera', aman: 'Aman' };

  const $ = (id) => document.getElementById(id);
  const ingatan = {
    baca(k) { try { return localStorage.getItem('cs_' + k); } catch (e) { return null; } },
    simpan(k, v) { try { localStorage.setItem('cs_' + k, v); } catch (e) { /* penyimpanan browser tidak tersedia */ } },
    hapus(k) { try { localStorage.removeItem('cs_' + k); } catch (e) { /* penyimpanan browser tidak tersedia */ } }
  };

  const state = {
    data: null, token: ingatan.baca('token') || '', halaman: 'beranda', kendaraanId: ingatan.baca('kendaraan') || '',
    riwayat: { cari: '', kendaraan: '', tahun: '', tipe: '' }, cariPart: '', cariTools: '', saringTools: 'semua',
    grafik: null, alatMenunggu: 0, tabJadwal: 'berkala'
  };

  /* ---------- Pembantu ---------- */
  const aman = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ribuan = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const rupiah = (n) => 'Rp' + ribuan(n);
  const angkaDari = (t) => { const s = String(t).replace(/\D/g, ''); return s === '' ? null : Number(s); };
  /** Angka desimal gaya Indonesia: 30,5. Titik juga diterima saat mengetik. */
  const desimalDari = (t) => { const s = String(t).trim().replace(',', '.'); return /^\d+(\.\d*)?$/.test(s) ? Number(s) : null; };
  const desimal = (n, maks = 2) => n.toLocaleString('id-ID', { maximumFractionDigits: maks });
  const tglTeks = (t) => { if (!t) return ''; const [y, m, d] = t.split('-').map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };
  const isoLokal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hariIni = () => isoLokal(new Date());
  const jumlah = (daftar) => daftar.reduce((t, s) => t + (s.nominal || 0), 0);
  const cocok = (kata, ...isi) => kata.toLowerCase().split(/\s+/).every((k) => isi.join(' ').toLowerCase().includes(k));
  const kendaraanAktif = () => state.data.kendaraan.find((k) => k.id === state.kendaraanId) || state.data.kendaraan[0] || null;
  /** Warna mengikuti urutan kendaraan ditambahkan, jadi kendaraan baru otomatis mendapat warna berikutnya. */
  const JUMLAH_WARNA = 7;
  const warnaKendaraan = (id) => { const i = state.data.kendaraan.findIndex((k) => k.id === id); return i < 0 ? '' : 'warna-' + (i % JUMLAH_WARNA + 1); };
  const ikonKendaraan = (k) => (k && k.jenis === 'Motor' ? 'bi-scooter' : 'bi-car-front');
  const opsi = (daftar, terpilih) => daftar.map(([v, t]) => `<option value="${aman(v)}"${v === terpilih ? ' selected' : ''}>${aman(t)}</option>`).join('');

  /** Menambah bulan tanpa melompat ke bulan berikutnya (31 Jan + 1 bulan = 28 Feb). */
  function tambahBulan(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const akhir = new Date(y, m - 1 + n + 1, 0).getDate();
    return isoLokal(new Date(y, m - 1 + n, Math.min(d, akhir)));
  }

  function pesan(teks, galat) {
    const el = document.createElement('div');
    el.textContent = teks;
    if (galat) el.className = 'galat-pesan';
    $('pesan').append(el);
    setTimeout(() => el.remove(), galat ? 6000 : 3000);
  }

  /** Memanggil server Apps Script. Kegagalan dilempar sebagai Error. */
  async function server(aksi, ...isi) {
    const token = state.token;
    let hasil;
    try {
      // text/plain wajib dipakai, karena Apps Script menolak permintaan preflight dari application/json.
      const r = await fetch(GAS_URL, {
        method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ aksi, token, isi }), signal: AbortSignal.timeout(90000)
      });
      hasil = await r.json();
    } catch (e) {
      throw new Error(navigator.onLine === false ? 'HP sedang offline. Sambungkan internet lalu coba lagi.' : 'Server tidak bisa dihubungi. Coba lagi sebentar.');
    }
    if (hasil.success) return hasil;
    if (hasil.kode === 'SESI' && token === state.token) mintaPin();
    throw new Error(hasil.message || 'Server tidak membalas.');
  }

  async function denganProses(teks, kerja) {
    $('prosesTeks').textContent = teks;
    $('proses').hidden = false;
    try { return await kerja(); } finally { $('proses').hidden = true; }
  }

  /** Data tersimpan di HP bisa berasal dari versi lama yang belum punya bagian ini. */
  const lengkapi = (data) => ({ ...data, bbm: data.bbm || [], harian: data.harian || [], cek: data.cek || [], surat: data.surat || [] });

  function terapkan(data) {
    state.data = lengkapi(data);
    if (!data.kendaraan.some((k) => k.id === state.kendaraanId)) state.kendaraanId = data.kendaraan[0] ? data.kendaraan[0].id : '';
    ingatan.simpan('data', JSON.stringify(data));
    document.querySelectorAll('[data-nama-app]').forEach((el) => { el.textContent = data.config.APP_NAME; });
    const perawatan = new Set([...JENIS_PERAWATAN, ...data.service.map((s) => s.perawatan).filter(Boolean)]);
    $('daftarPerawatan').innerHTML = [...perawatan].map((p) => `<option value="${aman(p)}">`).join('');
    $('daftarBengkel').innerHTML = [...new Set(data.service.map((s) => s.bengkel).filter(Boolean))].map((b) => `<option value="${aman(b)}">`).join('');
    gambar();
  }

  async function muat() {
    try {
      const r = await server('ambilData');
      if (!$('dialog').classList.contains('show')) terapkan(r.data); else state.data = lengkapi(r.data);
    } catch (e) {
      if (!state.token) return;
      if (state.data) pesan('Menampilkan data terakhir di perangkat ini. ' + e.message, true);
      else $(state.halaman).innerHTML = `<div class="badan"><div class="kosong"><i class="bi bi-wifi-off"></i><p>${aman(e.message)}</p><button type="button" class="btn-utama" data-aksi="muatUlang">Coba lagi</button></div></div>`;
    }
  }

  /* ---------- Navigasi satu halaman ---------- */
  function navigateTo(nama) {
    if (nama === state.halaman) { tampilkan(nama); return; }
    if (nama === 'beranda') { history.back(); return; }
    history[state.halaman === 'beranda' ? 'pushState' : 'replaceState']({ halaman: nama }, '');
    tampilkan(nama);
  }

  function tampilkan(nama) {
    state.halaman = nama;
    document.querySelectorAll('.halaman').forEach((h) => { h.hidden = h.id !== nama; });
    document.querySelectorAll('.navbawah [data-ke]').forEach((b) => {
      if (b.dataset.ke === nama) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    gambar();
    window.scrollTo(0, 0);
  }

  /** Tombol Kembali Android menutup dialog dulu, lalu kembali ke Beranda. */
  let abaikanKembali = false;
  window.addEventListener('popstate', (e) => {
    if (abaikanKembali) { abaikanKembali = false; return; }
    const dialogTerbuka = dialog.terbuka;
    if (!$('konfirmasi').hidden) {
      history.pushState({ halaman: state.halaman, dialog: dialogTerbuka }, '');
      $('konfirmasiBatal').click();
    } else if (dialogTerbuka) {
      if (dialog.berubah) history.pushState({ halaman: state.halaman, dialog: true }, '');
      dialog.tutupNanti = !dialog.tampil;
      dialog.kotak.hide();
    } else tampilkan((e.state && e.state.halaman) || 'beranda');
  });

  function gambar() {
    if (!state.data) {
      $(state.halaman).innerHTML = kepala('Memuat data') + `<div class="badan"><div class="daftar">${'<div class="kerangka"></div>'.repeat(4)}</div></div>`;
      return;
    }
    if (state.grafik) { state.grafik.destroy(); state.grafik = null; }
    ({ beranda, riwayat, jadwal, bbm, part, tools, pengaturan })[state.halaman]();
  }

  const kepala = (judul, tombol = '', isi = '') => `
    <header class="kepala"><div class="kepala-dalam">
      <div class="kepala-baris"><h1>${aman(judul)}</h1>${tombol}</div>${isi}
    </div></header>`;
  const tombolIkon = (aksi, ikon, label, lain = '') => `<button type="button" class="tombol-ikon" data-aksi="${aksi}" aria-label="${label}" ${lain}><i class="bi ${ikon}"></i></button>`;
  const kosong = (ikon, teks, aksi, label) => `<div class="kosong"><i class="bi ${ikon}"></i><p>${teks}</p>${aksi ? `<button type="button" class="btn-utama" data-aksi="${aksi}">${label}</button>` : ''}</div>`;

  /* ---------- Beranda ---------- */
  function sisaTeks(j) {
    const s = [];
    if (j.sisaKm !== null) s.push(j.sisaKm > 0 ? `${ribuan(j.sisaKm)} KM lagi` : `lewat ${ribuan(-j.sisaKm)} KM`);
    if (j.sisaHari !== null) s.push(j.sisaHari > 0 ? `${ribuan(j.sisaHari)} hari lagi` : j.sisaHari === 0 ? 'hari ini' : `lewat ${ribuan(-j.sisaHari)} hari`);
    const t = s.join(' · ');
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  const targetTeks = (j) => [j.kmBerikut ? 'KM ' + ribuan(j.kmBerikut) : '', tglTeks(j.tglBerikut)].filter(Boolean).join(' atau ');

  const itemJadwal = (j) => `
    <button type="button" class="item" data-aksi="ubahRincian" data-id="${aman(j.id)}">
      <i class="bi ${j.status === 'aman' ? 'bi-check2' : 'bi-exclamation-lg'} ${j.status}"></i>
      <span class="item-teks"><b>${aman(j.nama)}</b><span>${sisaTeks(j)}</span><span>Ganti di ${targetTeks(j)}</span></span>
      <span class="lencana ${j.status}">${LABEL_STATUS[j.status]}</span>
    </button>`;

  function pilihKendaraan(k) {
    return `<div class="pilih-kendaraan ${warnaKendaraan(k.id)}"><i class="bi ${ikonKendaraan(k)} ubin-warna"></i>
      <select data-ubah="kendaraan" aria-label="Pilih kendaraan">${opsi(state.data.kendaraan.map((x) => [x.id, x.nama + (x.plat ? ' · ' + x.plat : '')]), k.id)}</select></div>`;
  }

  function beranda() {
    const k = kendaraanAktif();
    const tombol = tombolIkon('tema', document.documentElement.dataset.theme === 'dark' ? 'bi-sun' : 'bi-moon-stars', 'Ganti tema') + tombolIkon('buka', 'bi-sliders', 'Pengaturan', 'data-ke="pengaturan"');
    if (!k) {
      $('beranda').innerHTML = kepala(state.data.config.APP_NAME, tombol) + `<div class="badan">${kosong('bi-car-front', 'Tambahkan mobil atau motor pertama Anda untuk mulai mencatat.', 'kendaraan', 'Tambah kendaraan')}</div>`;
      return;
    }
    const umurKm = k.tglKm ? Math.round((Date.parse(hariIni()) - Date.parse(k.tglKm)) / 864e5) : null;
    const jadwalnya = state.data.jadwal.filter((j) => j.kendaraanId === k.id);
    const mendesak = jadwalnya.filter((j) => j.status !== 'aman');
    const tampil = mendesak.length ? mendesak : jadwalnya.slice(0, 3);
    const catatan = state.data.service.filter((s) => s.kendaraanId === k.id);
    const biaya = biayaBulanan(catatan);
    const surat = suratBeranda();

    $('beranda').innerHTML = kepala(state.data.config.APP_NAME, tombol, `
      <div class="kartu-km"><div>
        ${pilihKendaraan(k)}
        <div class="baris-km"><div>
          <div class="km-besar angka">${k.kmTerakhir === null ? 'Belum ada' : ribuan(k.kmTerakhir)} <small>KM</small></div>
          <div class="ket">${umurKm === null ? 'Isi KM agar jadwal bisa dihitung' : umurKm <= 0 ? 'Diperbarui hari ini' : `Diperbarui ${ribuan(umurKm)} hari lalu`}</div>
        </div>${suratDepan(k)}</div>
        <button type="button" class="konsumsi" data-aksi="buka" data-ke="bbm"><i class="bi bi-fuel-pump"></i><span>Konsumsi BBM</span><b class="angka">${konsumsiDepan(k.id)}</b></button>
      </div>
      <div class="aksi-cepat">
        <button type="button" data-aksi="km"><i class="bi bi-speedometer2"></i>Isi KM</button>
        <button type="button" data-aksi="bukaBerkala"><i class="bi bi-calendar-check"></i>Jadwal</button>
        <button type="button" data-aksi="buka" data-ke="bbm"><i class="bi bi-fuel-pump"></i>BBM</button>
        <button type="button" data-aksi="kendaraan"><i class="bi bi-plus-lg"></i>Kendaraan</button>
      </div></div>`) + `
      <div class="badan dua-kolom">
        <div>
          <div class="bagian-kepala"><h2>${mendesak.length || surat.includes('lencana') ? 'Perlu perhatian' : 'Jadwal berikutnya'}</h2><button type="button" class="tautan" data-aksi="bukaBerkala">Lihat semua</button></div>
          <div class="daftar">${ringkasHarian(k)}${surat}${tampil.map(itemJadwal).join('') || kosong('bi-calendar-check', 'Belum ada jadwal. Isi "Ganti lagi di KM" saat mencatat service.', 'catat', 'Catat service')}</div>
        </div>
        <div>
          <div class="bagian-kepala"><h2>Biaya 12 bulan terakhir</h2></div>
          <div class="panel">
            <div class="nilai angka">${rupiah(biaya.total)}</div>
            <div class="bagi redup"><span>Part ${rupiah(biaya.part)}</span><span>Jasa ${rupiah(biaya.jasa)}</span></div>
            <div class="grafik"><canvas id="grafikBiaya" role="img" aria-label="Grafik biaya service per bulan"></canvas></div>
            <div class="ringkasan"><i class="bi bi-lightbulb"></i><p>${ringkasan(k, biaya, jadwalnya, umurKm)}</p></div>
          </div>
        </div>
        <button type="button" class="versi" data-aksi="buka" data-ke="pengaturan">Versi ${VERSI}${serverLama() ? ' · server belum diperbarui' : ''}</button>
      </div>`;
    gambarGrafik(biaya);
  }

  function biayaBulanan(catatan) {
    const kini = new Date();
    const bulan = Array.from({ length: 12 }, (_, i) => {
      const d = new Date(kini.getFullYear(), kini.getMonth() - 11 + i, 1);
      return { kunci: isoLokal(d).slice(0, 7), label: BULAN[d.getMonth()], penuh: `${BULAN[d.getMonth()]} ${d.getFullYear()}`, total: 0 };
    });
    const peta = Object.fromEntries(bulan.map((b) => [b.kunci, b]));
    const masuk = catatan.filter((s) => peta[s.tanggal.slice(0, 7)]);
    masuk.forEach((s) => { peta[s.tanggal.slice(0, 7)].total += s.nominal || 0; });
    const jasa = jumlah(masuk.filter((s) => s.tipe === 'Jasa'));
    return { bulan, masuk, total: jumlah(masuk), jasa, part: jumlah(masuk) - jasa };
  }

  function ringkasan(k, biaya, jadwalnya, umurKm) {
    const kalimat = [];
    if (biaya.total) {
      const puncak = biaya.bulan.reduce((a, b) => (b.total > a.total ? b : a));
      const mahal = biaya.masuk.reduce((a, b) => (b.nominal > a.nominal ? b : a));
      kalimat.push(`Biaya terbesar ada di ${puncak.penuh}, yaitu ${rupiah(puncak.total)}.`, `Rincian termahal adalah ${aman(mahal.rincian)} (${rupiah(mahal.nominal)}).`);
    } else kalimat.push('Belum ada biaya dalam 12 bulan terakhir.');
    const lewat = jadwalnya.filter((j) => j.status === 'lewat').length;
    if (lewat) kalimat.push(`${lewat} jadwal sudah lewat.`);
    if (umurKm > 30) kalimat.push('KM sudah lebih dari sebulan tidak diperbarui, jadi status jadwal bisa meleset.');
    return kalimat.join(' ');
  }

  function gambarGrafik(biaya) {
    if (!window.Chart) { document.querySelector('.grafik').hidden = true; return; }
    const css = getComputedStyle(document.documentElement);
    const warna = (n) => css.getPropertyValue(n).trim();
    const terang = document.documentElement.dataset.theme !== 'dark';
    Chart.defaults.font.family = '"Plus Jakarta Sans", system-ui, sans-serif';
    state.grafik = new Chart($('grafikBiaya'), {
      type: 'bar',
      data: { labels: biaya.bulan.map((b) => b.label), datasets: [{ data: biaya.bulan.map((b) => b.total), backgroundColor: terang ? '#7f9a1d' : '#c3dc3c', borderRadius: 5, maxBarThickness: 26 }] },
      options: {
        maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: false }, tooltip: { displayColors: false, callbacks: { title: (t) => biaya.bulan[t[0].dataIndex].penuh, label: (t) => rupiah(t.raw) } } },
        scales: {
          x: { grid: { display: false }, border: { color: warna('--garis') }, ticks: { color: warna('--redup'), maxRotation: 0, autoSkip: false, font: { size: 11 } } },
          y: { beginAtZero: true, border: { display: false }, grid: { color: warna('--garis') }, ticks: { color: warna('--redup'), maxTicksLimit: 4, callback: (v) => (v >= 1e6 ? String(v / 1e6).replace('.', ',') + ' jt' : v >= 1e3 ? v / 1e3 + ' rb' : v) } }
        }
      }
    });
  }

  /* ---------- Riwayat ---------- */
  function riwayat() {
    const f = state.riwayat;
    const tahun = [...new Set(state.data.service.map((s) => s.tanggal.slice(0, 4)))].sort().reverse();
    $('riwayat').innerHTML = kepala('Riwayat service') + `
      <div class="badan">
        <div class="saring">
          <input type="search" data-cari="riwayat" value="${aman(f.cari)}" placeholder="Cari part, bengkel, keterangan" aria-label="Cari riwayat">
          <div class="saring-baris">
            <select data-saring="kendaraan" aria-label="Kendaraan">${opsi([['', 'Semua'], ...state.data.kendaraan.map((k) => [k.id, k.nama])], f.kendaraan)}</select>
            <select data-saring="tahun" aria-label="Tahun">${opsi([['', 'Tahun'], ...tahun.map((t) => [t, t])], f.tahun)}</select>
            <select data-saring="tipe" aria-label="Jenis">${opsi([['', 'Jenis'], ['Part', 'Part'], ['Jasa', 'Jasa']], f.tipe)}</select>
          </div>
        </div>
        <div id="hasilRiwayat"></div>
      </div>`;
    hasilRiwayat();
  }

  function hasilRiwayat() {
    const f = state.riwayat;
    const kendaraan = Object.fromEntries(state.data.kendaraan.map((k) => [k.id, k]));
    const lolos = state.data.service.filter((s) => (!f.kendaraan || s.kendaraanId === f.kendaraan) && (!f.tahun || s.tanggal.startsWith(f.tahun)) &&
      (!f.tipe || s.tipe === f.tipe) && cocok(f.cari, s.rincian, s.perawatan, s.bengkel, s.keterangan));
    const grup = new Map();
    lolos.forEach((s) => { if (!grup.has(s.kunjunganId)) grup.set(s.kunjunganId, []); grup.get(s.kunjunganId).push(s); });
    const urut = [...grup.values()].sort((a, b) => b[0].tanggal.localeCompare(a[0].tanggal) || b[0].createdAt.localeCompare(a[0].createdAt));

    $('hasilRiwayat').innerHTML = !urut.length
      ? (state.data.service.length ? kosong('bi-search', 'Tidak ada catatan yang cocok dengan pencarian ini.') : kosong('bi-receipt', 'Belum ada catatan service.', 'catat', 'Catat service'))
      : `<div class="bagian-kepala"><span class="redup">${lolos.length} rincian</span><b class="angka">${rupiah(jumlah(lolos))}</b></div><div class="daftar" style="gap:14px">${urut.map((items) => {
        const s = items[0];
        const k = kendaraan[s.kendaraanId];
        return `<article class="kunjungan ${warnaKendaraan(s.kendaraanId)}">
          <div class="kunjungan-kepala"><i class="bi ${ikonKendaraan(k)} ubin-warna"></i><div><b>${tglTeks(s.tanggal)}</b><span class="redup"><strong>${aman(k ? k.nama : 'Kendaraan dihapus')}</strong>${s.km !== null ? ' · KM ' + ribuan(s.km) : ''}${s.bengkel ? ' · ' + aman(s.bengkel) : ''}</span></div><b class="angka">${rupiah(jumlah(items))}</b></div>
          <ul>${items.map((i) => `<li><div>${aman(i.rincian)}${i.kmBerikut || i.tglBerikut ? `<small class="ganti">Ganti di ${targetTeks(i)}</small>` : ''}${i.keterangan ? `<small>${aman(i.keterangan)}</small>` : ''}</div><span class="angka">${rupiah(i.nominal || 0)}</span></li>`).join('')}</ul>
          <div class="kunjungan-kaki">
            <button type="button" class="tautan" data-aksi="ubahKunjungan" data-id="${aman(s.kunjunganId)}">Ubah</button>
            <button type="button" class="tautan" data-aksi="cetakKunjungan" data-id="${aman(s.kunjunganId)}"><i class="bi bi-printer"></i> Cetak</button>
            ${s.notaId ? `<button type="button" class="tautan" data-aksi="lihatNota" data-id="${aman(s.notaId)}">Foto nota</button>` : ''}
          </div></article>`;
      }).join('')}</div>`;
  }

  /** Kartu gantungan seukuran struk. Selalu memuat semua rincian, walau Riwayat sedang disaring. */
  function kartuCetak(items, ringkas) {
    const s = items[0];
    const k = state.data.kendaraan.find((x) => x.id === s.kendaraanId) || { nama: 'Kendaraan dihapus' };
    const data = [['Tanggal', tglTeks(s.tanggal)], ['KM', s.km === null ? '' : ribuan(s.km)], ['Bengkel', s.bengkel]].filter(([, nilai]) => nilai);
    const ganti = new Map();
    items.filter((i) => i.kmBerikut || i.tglBerikut).sort((x, y) => (x.kmBerikut || Infinity) - (y.kmBerikut || Infinity) || x.tglBerikut.localeCompare(y.tglBerikut))
      .forEach((i) => ganti.set(targetTeks(i), [...(ganti.get(targetTeks(i)) || []), i.perawatan || i.rincian]));
    return `<div class="lubang"></div>
      <h1>${aman(k.nama)}</h1>${k.plat ? `<p class="plat">${aman(k.plat)}</p>` : ''}
      <dl>${data.map(([label, nilai]) => `<div><dt>${label}</dt><dd>${aman(nilai)}</dd></div>`).join('')}</dl>
      ${ganti.size ? `<h2>Ganti lagi</h2>${[...ganti].map(([target, nama]) => `<div class="ganti-lagi"><b>${target}</b><span>${aman(nama.join(', '))}</span></div>`).join('')}` : ''}
      ${ringkas ? '' : `<h2>Yang dikerjakan</h2><ul>${items.map((i) => `<li><span>${aman(i.rincian)}${i.keterangan ? `<small>${aman(i.keterangan)}</small>` : ''}</span><span>${ribuan(i.nominal || 0)}</span></li>`).join('')}</ul>
      <div class="jumlah"><span>Total</span><span>${rupiah(jumlah(items))}</span></div>`}`;
  }

  /** Pilihan cetak dengan pratinjau kartu yang mengikuti pilihannya. */
  function formCetak(kunjunganId) {
    const items = state.data.service.filter((s) => s.kunjunganId === kunjunganId);
    const adaGanti = items.some((i) => i.kmBerikut || i.tglBerikut);
    bukaDialog({
      judul: 'Cetak kartu',
      isi: `<div data-tanpa-simpan><div class="dua">${isianPilih('lebar', 'Lebar struk', [['58', '58 mm'], ['80', '80 mm']], ingatan.baca('lebarStruk') || '58')}
        ${adaGanti ? isianPilih('isiKartu', 'Isi kartu', [['lengkap', 'Lengkap'], ['ringkas', 'Jadwal ganti saja']], ingatan.baca('isiKartu') || 'lengkap') : ''}</div></div>
        <div class="pratinjau"><div id="pratinjau"></div><p class="redup" id="ukuranKartu"></p></div>`,
      kaki: '<button type="submit" class="btn-utama" style="width:100%"><i class="bi bi-printer"></i>Cetak</button>',
      simpan: () => {
        dialog.kotak.hide();
        cetak(items[0].tanggal);
      }
    });
    const perbarui = () => {
      const lebar = $('f_lebar').value;
      ingatan.simpan('lebarStruk', lebar);
      if (adaGanti) ingatan.simpan('isiKartu', $('f_isiKartu').value);
      siapkanKartu(items, lebar, adaGanti && $('f_isiKartu').value === 'ringkas');
    };
    $('f_lebar').addEventListener('change', perbarui);
    if (adaGanti) $('f_isiKartu').addEventListener('change', perbarui);
    perbarui();
  }

  /** Mengisi kartu cetak dan pratinjaunya dari isi yang sama. */
  function siapkanKartu(items, lebar, ringkas) {
    const kartu = $('cetak');
    kartu.className = $('pratinjau').className = 'struk struk' + lebar;
    kartu.innerHTML = $('pratinjau').innerHTML = kartuCetak(items, ringkas);
    // Tinggi halaman mengikuti isi kartu, supaya struk tidak terpotong atau menyisakan kertas kosong.
    const tinggi = Math.ceil(kartu.offsetHeight * 25.4 / 96) + 2;
    $('ukuranCetak').textContent = `@page { size: ${lebar}mm ${tinggi}mm; margin: 0; }`;
    $('ukuranKartu').textContent = `Ukuran cetak ${desimal(lebar / 10)} × ${desimal(tinggi / 10)} cm`;
  }

  function cetak(tanggal) {
    const judulLama = document.title;
    document.title = 'Kartu service ' + tanggal; // menjadi nama file saat disimpan sebagai PDF
    window.addEventListener('afterprint', () => { document.title = judulLama; }, { once: true });
    window.print();
  }

  /* ---------- Jadwal ---------- */
  /* ---------- Pajak, plat, dan SIM ---------- */
  const serverLama = () => !(parseFloat(state.data.versi) >= parseFloat(VERSI_SERVER));

  function itemSurat(jenis, kendaraanId, tampilkanMilik) {
    const info = JENIS_SURAT[jenis];
    const s = state.data.surat.find((x) => x.jenis === jenis && x.kendaraanId === kendaraanId);
    const milik = tampilkanMilik && kendaraanId ? (state.data.kendaraan.find((k) => k.id === kendaraanId) || {}).nama : '';
    return `<button type="button" class="item" data-aksi="formSurat" data-jenis="${jenis}" data-kendaraan="${aman(kendaraanId)}">
      <i class="bi ${info.ikon} ${s && s.status !== 'aman' ? s.status : ''}"></i>
      <span class="item-teks"><b>${info.nama}${milik ? ' · ' + aman(milik) : ''}</b>${s ? `<span>${sisaTeks({ sisaKm: null, sisaHari: s.sisaHari })}</span><span>Jatuh tempo ${tglTeks(s.jatuhTempo)}</span>${s.catatan ? `<span>${aman(s.catatan)}</span>` : ''}` : '<span>Ketuk untuk mengisi tanggal</span>'}</span>
      ${s ? `<span class="lencana ${s.status}">${LABEL_STATUS[s.status]}</span>` : ''}</button>`;
  }

  const isiSurat = (k) => (serverLama() ? kosong('bi-cloud-slash', 'Fitur ini butuh Kode.gs versi ' + VERSI_SERVER + ' di Apps Script. Server Anda belum diperbarui.') : `
    <div><div class="bagian-kepala"><h2>${aman(k.nama)}</h2></div><div class="daftar">${itemSurat('PAJAK', k.id)}${itemSurat('PLAT', k.id)}</div></div>
    <div><div class="bagian-kepala"><h2>SIM</h2></div><div class="daftar">${itemSurat('SIM_MOBIL', '')}${itemSurat('SIM_MOTOR', '')}</div></div>
    <p class="redup">Status menjadi Segera 30 hari sebelum jatuh tempo, dan pengingat dikirim lewat email.</p>`);

  /** Di Beranda, surat semua kendaraan ditampilkan supaya pajak kendaraan yang sedang tidak dipilih tidak terlewat. */
  function suratBeranda() {
    if (serverLama()) return '';
    if (!state.data.surat.length) return '<button type="button" class="item" data-aksi="bukaSurat"><i class="bi bi-person-vcard"></i><span class="item-teks"><b>Pajak, plat, dan SIM</b><span>Isi tanggalnya supaya diingatkan</span></span></button>';
    return state.data.surat.filter((s) => s.status !== 'aman').map((s) => itemSurat(s.jenis, s.kendaraanId, true)).join('');
  }

  /** Pajak kendaraan yang dipilih dan SIM yang sesuai jenisnya, ditampilkan di samping KM. */
  function suratDepan(k) {
    if (serverLama()) return '';
    const kotak = (jenis, kendaraanId, label) => {
      const s = state.data.surat.find((x) => x.jenis === jenis && x.kendaraanId === kendaraanId);
      return `<button type="button" class="${s ? s.status : ''}" data-aksi="formSurat" data-jenis="${jenis}" data-kendaraan="${aman(kendaraanId)}" aria-label="${label}, ${s ? 'berlaku sampai ' + tglTeks(s.jatuhTempo) + ', ' + LABEL_STATUS[s.status] : 'belum diisi'}"><span>${label}</span><b>${s ? tglTeks(s.jatuhTempo) : 'Isi tanggal'}</b></button>`;
    };
    return `<div class="surat-depan">${kotak('PAJAK', k.id, 'Pajak')}${k.jenis === 'Motor' ? kotak('SIM_MOTOR', '', 'SIM motor') : kotak('SIM_MOBIL', '', 'SIM mobil')}</div>`;
  }

  function tambahTahun(tanggal, tahun) {
    const [y, m, d] = tanggal.split('-').map(Number);
    const akhirBulan = new Date(y + tahun, m, 0).getDate();
    return isoLokal(new Date(y + tahun, m - 1, Math.min(d, akhirBulan)));
  }

  function formSurat(jenis, kendaraanId) {
    const info = JENIS_SURAT[jenis];
    const lama = state.data.surat.find((x) => x.jenis === jenis && x.kendaraanId === kendaraanId);
    const milik = state.data.kendaraan.find((k) => k.id === kendaraanId);
    bukaDialog({
      judul: info.nama + (milik ? ' ' + milik.nama : ''),
      isi: isian('jatuhTempo', 'Berlaku sampai', lama ? lama.jatuhTempo : '', 'type="date"') + `<p class="redup" id="petunjukSurat" role="status" style="margin-bottom:16px">${info.petunjuk}</p>` +
        (lama ? `<button type="button" class="btn-kedua" style="width:100%;margin-bottom:16px" data-aksi="perpanjangSurat" data-jenis="${jenis}" data-tanggal="${aman(lama.jatuhTempo)}"><i class="bi bi-arrow-repeat"></i>${info.selesai}</button>` : '') +
        isian('catatan', 'Catatan', lama ? lama.catatan : '', 'maxlength="300" placeholder="Boleh dikosongkan"'),
      kaki: kakiForm(lama ? 'hapusSurat' : ''),
      simpan: () => {
        bersihkanGalat($('dialogIsi'));
        if (!$('f_jatuhTempo').value) galat($('f_jatuhTempo'), 'Isi tanggal jatuh tempo.');
        if (lolos($('dialogIsi'))) kirim('Menyimpan', 'simpanSurat', { jenis, kendaraanId, jatuhTempo: $('f_jatuhTempo').value, catatan: $('f_catatan').value.trim() });
      }
    });
    dialog.hapus = lama ? { jenis, kendaraanId, judul: info.nama } : null;
  }

  /* ---------- Versi ---------- */
  /** Membandingkan versi yang sedang berjalan dengan yang ada di GitHub Pages. Mengembalikan null jika tidak bisa dicek. */
  async function versiTerbit() {
    try { return (await (await fetch('./versi.json', { cache: 'no-store' })).json()).versi; } catch (e) { return null; }
  }

  async function gambarVersi() {
    const terbit = await versiTerbit();
    const el = $('versiAplikasi');
    if (!el) return;
    if (terbit === null) el.innerHTML = 'Belum bisa dicek, HP sedang offline';
    else if (terbit === VERSI) el.innerHTML = '<span class="teks-aman">Sudah versi terbaru</span>';
    else el.innerHTML = `<span class="teks-masalah">Ada versi ${aman(terbit)}. Ketuk untuk memuat ulang</span>`;
  }

  function jadwal() {
    const k = kendaraanAktif();
    const harian = state.tabJadwal === 'harian';
    const daftar = k ? state.data.jadwal.filter((j) => j.kendaraanId === k.id) : [];
    $('jadwal').innerHTML = kepala('Perawatan', k ? (state.tabJadwal === 'surat' ? '' : harian ? tombolIkon('formHarian', 'bi-plus-lg', 'Tambah cek harian') : tombolIkon('km', 'bi-speedometer2', 'Isi KM')) : '', k ? pilihKendaraan(k) : '') + `
      <div class="badan">
        <div class="chip">${[['berkala', 'Berkala'], ['harian', 'Harian'], ['surat', 'Pajak & SIM']].map(([v, t]) => `<button type="button" data-aksi="tabJadwal" data-nilai="${v}" aria-pressed="${state.tabJadwal === v}">${t}</button>`).join('')}</div>
        ${state.tabJadwal === 'surat' && k ? isiSurat(k) : harian && k ? '<div id="isiHarian" style="display:grid;gap:26px"></div>' : daftar.length ? `<div class="daftar">${daftar.map(itemJadwal).join('')}</div>` : kosong('bi-calendar-check', 'Belum ada jadwal untuk kendaraan ini. Isi "Ganti lagi di KM" saat mencatat service.', 'catat', 'Catat service')}
      </div>`;
    if (harian && k) isiHarian(k);
  }

  /* ---------- Perawatan harian ---------- */
  // Hasil yang belum sampai ke server. Selalu ditampilkan di atas data server agar centang tidak berkedip.
  const cekLokal = new Map();
  let jedaCek = null;

  const hasilCek = (itemId, tanggal) => cekLokal.get(tanggal + '|' + itemId) || state.data.cek.find((c) => c.itemId === itemId && c.tanggal === tanggal) || { hasil: '', catatan: '' };

  function hitungHarian(k, tanggal) {
    const daftar = state.data.harian.filter((h) => h.kendaraanId === k.id).map((h) => ({ ...h, cek: hasilCek(h.id, tanggal) }));
    return { daftar, sudah: daftar.filter((h) => h.cek.hasil).length, masalah: daftar.filter((h) => h.cek.hasil === 'Masalah').length };
  }

  function ringkasHarian(k) {
    const { daftar, sudah, masalah } = hitungHarian(k, hariIni());
    if (!daftar.length) return '';
    const [kelas, label] = masalah ? ['lewat', 'Masalah'] : sudah === daftar.length ? ['aman', 'Selesai'] : ['segera', 'Belum'];
    return `<button type="button" class="item" data-aksi="bukaHarian"><i class="bi bi-clipboard-check ${kelas}"></i>
      <span class="item-teks"><b>Cek harian</b><span>${sudah} dari ${daftar.length} sudah dicek${masalah ? `, ${masalah} bermasalah` : ''}</span></span><span class="lencana ${kelas}">${label}</span></button>`;
  }

  function isiHarian(k) {
    const { daftar, sudah, masalah } = hitungHarian(k, hariIni());
    if (!daftar.length) {
      $('isiHarian').innerHTML = kosong('bi-clipboard-check', 'Buat daftar cek harian untuk kendaraan ini, seperti oli, air radiator, dan ban. Isinya bisa diubah kapan saja.', 'buatHarian', 'Buat daftar harian');
      return;
    }
    const pekan = Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setDate(d.getDate() - 6 + i); return { d, ...hitungHarian(k, isoLokal(d)) }; });
    $('isiHarian').innerHTML = `
      <div class="panel">
        <div class="nilai angka">${sudah} dari ${daftar.length}</div>
        <div class="redup">sudah dicek hari ini${masalah ? `, ${masalah} bermasalah` : ''}</div>
        <div class="pekan">${pekan.map((h) => `<div><span class="${h.masalah ? 'masalah' : h.sudah === daftar.length ? 'penuh' : h.sudah ? 'sebagian' : ''}" title="${h.sudah} dari ${daftar.length} dicek">${h.sudah}</span>${['Min', 'Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab'][h.d.getDay()]}</div>`).join('')}</div>
        ${sudah < daftar.length ? `<button type="button" class="btn-utama" style="width:100%;margin-top:16px" data-aksi="semuaOk"><i class="bi bi-check-all"></i>${sudah ? 'Tandai sisanya OK' : 'Semua OK'}</button>` : ''}
      </div>
      <div class="daftar">${daftar.map((h) => `
        <div class="item">
          <button type="button" class="cek${h.cek.hasil === 'Masalah' ? ' masalah' : ''}" role="checkbox" aria-checked="${h.cek.hasil === 'Masalah' ? 'mixed' : h.cek.hasil === 'OK'}" aria-label="${aman(h.nama)} OK" data-aksi="tandaiCek" data-id="${aman(h.id)}"><i class="bi ${h.cek.hasil === 'Masalah' ? 'bi-exclamation-lg' : 'bi-check-lg'}"></i></button>
          <span class="item-teks"><b>${aman(h.nama)}</b>${h.cek.hasil === 'Masalah' ? `<span class="teks-masalah">${aman(h.cek.catatan || 'Bermasalah')}</span>` : h.cek.catatan ? `<span>${aman(h.cek.catatan)}</span>` : ''}</span>
          ${tombolIkon('formHarian', 'bi-pencil', 'Catat masalah atau ubah ' + aman(h.nama), `data-id="${aman(h.id)}"`)}
        </div>`).join('')}</div>`;
  }

  /** Beberapa ketukan dikumpulkan dulu, lalu dikirim sekali. */
  function catatCek(perubahan) {
    const tanggal = hariIni();
    perubahan.forEach(([itemId, hasil, catatan = '']) => cekLokal.set(tanggal + '|' + itemId, { itemId, tanggal, hasil, catatan }));
    if (state.halaman === 'jadwal') isiHarian(kendaraanAktif());
    clearTimeout(jedaCek);
    jedaCek = setTimeout(kirimCek, 900);
  }

  async function kirimCek() {
    clearTimeout(jedaCek);
    jedaCek = null;
    const kiriman = [...cekLokal].filter(([, c]) => !c.dikirim);
    if (!kiriman.length || !state.token) return;
    kiriman.forEach(([, c]) => { c.dikirim = true; });
    const lepas = () => kiriman.forEach(([kunci, c]) => { if (cekLokal.get(kunci) === c) cekLokal.delete(kunci); });
    try {
      const r = await server('simpanCek', { daftar: kiriman.map(([, c]) => ({ itemId: c.itemId, tanggal: c.tanggal, hasil: c.hasil, catatan: c.catatan })) });
      lepas();
      state.data.cek = r.data.cek;
      ingatan.simpan('data', JSON.stringify(state.data));
    } catch (e) {
      lepas();
      if (state.token) pesan('Cek harian belum tersimpan. ' + e.message, true);
    }
    if (state.data && state.halaman === 'jadwal' && state.tabJadwal === 'harian') isiHarian(kendaraanAktif());
  }

  function formHarian(id) {
    const k = kendaraanAktif();
    const lama = id ? state.data.harian.find((h) => h.id === id) : null;
    const cek = lama ? hasilCek(id, hariIni()) : null;
    bukaDialog({
      judul: lama ? lama.nama : 'Tambah cek harian',
      isi: (lama ? isianPilih('hasil', 'Hasil hari ini', [['', 'Belum dicek'], ['OK', 'OK'], ['Masalah', 'Ada masalah']], cek.hasil) + isian('catatan', 'Catatan hari ini', cek.catatan, 'maxlength="300" placeholder="Contoh: ban kiri depan kurang angin"') : '') +
        isian('nama', 'Nama cek', lama ? lama.nama : '', 'maxlength="80" placeholder="Contoh: Air radiator" autocomplete="off"'),
      kaki: kakiForm(lama ? 'hapusData' : ''),
      simpan: () => {
        bersihkanGalat($('dialogIsi'));
        const nama = $('f_nama').value.trim();
        if (!nama) galat($('f_nama'), 'Isi nama cek.');
        if (!lolos($('dialogIsi'))) return;
        if (lama) {
          const hasil = $('f_hasil').value;
          const catatan = hasil ? $('f_catatan').value.trim() : '';
          if (hasil !== cek.hasil || catatan !== cek.catatan) catatCek([[id, hasil, catatan]]);
          if (nama === lama.nama) { dialog.berubah = false; dialog.kotak.hide(); return; }
        }
        kirim('Menyimpan', 'simpanData', 'Harian', { id: lama ? id : '', kendaraanId: k.id, nama });
      }
    });
    dialog.hapus = lama ? { nama: 'Harian', id, judul: lama.nama } : null;
  }

  /* ---------- BBM metode full to full ---------- */
  /**
   * Menggabungkan baris per pengisian, urut dari odometer terkecil.
   * Konsumsi = jarak antara dua pengisian penuh dibagi semua liter yang masuk setelah pengisian penuh sebelumnya.
   */
  function daftarPengisian(kendaraanId) {
    const grup = new Map();
    state.data.bbm.filter((b) => b.kendaraanId === kendaraanId).forEach((b) => {
      if (!grup.has(b.pengisianId)) grup.set(b.pengisianId, { ...b, items: [], liter: 0, biaya: 0, hasil: null });
      const g = grup.get(b.pengisianId);
      g.items.push(b);
      g.liter += b.liter || 0;
      g.biaya += b.biaya || 0;
    });
    const urut = [...grup.values()].sort((a, b) => a.odometer - b.odometer);
    let awal = null;
    let liter = 0;
    let biaya = 0;
    urut.forEach((p) => {
      liter += p.liter;
      biaya += p.biaya;
      if (p.penuh === 'Tidak') return;
      if (awal && p.odometer > awal.odometer && liter > 0) p.hasil = { awal, jarak: p.odometer - awal.odometer, liter, biaya };
      awal = p;
      liter = 0;
      biaya = 0;
    });
    return urut;
  }

  const konsumsiTeks = ({ jarak, liter }) => `${desimal(jarak / liter, 1)} km/L`;

  function konsumsiDepan(kendaraanId) {
    const terakhir = daftarPengisian(kendaraanId).filter((p) => p.hasil).pop();
    return terakhir ? konsumsiTeks(terakhir.hasil) : 'Belum ada';
  }

  function bbm() {
    const k = kendaraanAktif();
    if (!k) { $('bbm').innerHTML = kepala('BBM') + `<div class="badan">${kosong('bi-car-front', 'Tambahkan kendaraan dulu untuk mencatat BBM.', 'kendaraan', 'Tambah kendaraan')}</div>`; return; }
    const daftar = daftarPengisian(k.id);
    const hasil = daftar.filter((p) => p.hasil).map((p) => p.hasil);
    const akhir = hasil[hasil.length - 1];
    const total = hasil.reduce((t, h) => ({ jarak: t.jarak + h.jarak, liter: t.liter + h.liter }), { jarak: 0, liter: 0 });
    $('bbm').innerHTML = kepala('Konsumsi BBM', tombolIkon('formBbm', 'bi-plus-lg', 'Catat isi BBM'), pilihKendaraan(k)) + `
      <div class="badan">
        ${daftar.length ? `<div class="panel">${akhir ? `
          <div class="redup">Konsumsi terakhir</div>
          <div class="nilai angka">${konsumsiTeks(akhir)}</div>
          <div class="bagi redup"><span>${ribuan(akhir.jarak)} KM</span><span>${desimal(akhir.liter)} liter</span><span>${rupiah(akhir.biaya / akhir.jarak)} per KM</span></div>
          ${hasil.length > 1 ? `<div class="ringkasan"><i class="bi bi-graph-up"></i><p>Rata-rata dari ${hasil.length} perhitungan: ${konsumsiTeks(total)}</p></div>` : ''}`
      : '<p>Pengisian awal sudah tercatat. Konsumsi muncul setelah pengisian penuh berikutnya.</p>'}
          <button type="button" class="btn-utama" style="width:100%;margin-top:16px" data-aksi="formBbm"><i class="bi bi-fuel-pump"></i>Catat isi BBM</button></div>
        <div class="daftar" style="gap:14px">${[...daftar].reverse().map(kartuPengisian).join('')}</div>`
      : kosong('bi-fuel-pump', 'Isi tangki sampai penuh, lalu catat odometer, liter, dan biayanya sebagai pengisian awal.', 'formBbm', 'Catat isi BBM')}
      </div>`;
  }

  const kartuPengisian = (p) => `<article class="kunjungan">
    <div class="kunjungan-kepala"><div><b>${tglTeks(p.tanggal)}</b><span class="redup">KM ${ribuan(p.odometer)} · ${desimal(p.liter)} liter${p.penuh === 'Tidak' ? ' · tidak penuh' : ''}</span></div><b class="angka">${rupiah(p.biaya)}</b></div>
    <ul>${p.items.map((i) => `<li><div>${aman(i.jenis)}<small>${desimal(i.liter)} liter</small></div><span class="angka">${rupiah(i.biaya || 0)}</span></li>`).join('')}
      ${p.hasil ? `<li><div>Konsumsi<small>KM ${ribuan(p.hasil.awal.odometer)} sampai ${ribuan(p.odometer)}</small></div><b class="angka">${konsumsiTeks(p.hasil)}</b></li>` : ''}
      ${p.catatan ? `<li><div><small>${aman(p.catatan)}</small></div></li>` : ''}</ul>
    <div class="kunjungan-kaki"><button type="button" class="tautan" data-aksi="formBbm" data-id="${aman(p.pengisianId)}">Ubah</button></div></article>`;

  /* ---------- Katalog part ---------- */
  const perKelompok = (daftar) => { const g = new Map(); daftar.forEach((d) => { if (!g.has(d.kelompok)) g.set(d.kelompok, []); g.get(d.kelompok).push(d); }); return [...g]; };

  function part() {
    $('part').innerHTML = kepala('Katalog part', tombolIkon('formPart', 'bi-plus-lg', 'Tambah part')) + `
      <div class="badan"><input type="search" data-cari="part" value="${aman(state.cariPart)}" placeholder="Cari part, merek, part number" aria-label="Cari part"><div id="hasilPart" style="display:grid;gap:26px"></div></div>`;
    hasilPart();
  }

  function hasilPart() {
    const daftar = state.data.part.filter((p) => cocok(state.cariPart, p.nama, p.jenisMerk, p.partNumber, p.catatan, p.kelompok));
    $('hasilPart').innerHTML = perKelompok(daftar).map(([nama, isi]) => `
      <div><div class="bagian-kepala"><h2>${aman(nama)}</h2></div><div class="daftar">${isi.map((p) => `
        <button type="button" class="item" data-aksi="formPart" data-id="${aman(p.id)}">
          <span class="item-teks"><b>${aman(p.nama)}</b><span>${aman(p.jenisMerk)}</span>${p.catatan ? `<span>${aman(p.catatan)}</span>` : ''}</span>
          <span class="item-kanan" style="max-width:45%;overflow-wrap:anywhere">${aman(p.partNumber)}</span>
        </button>`).join('')}</div></div>`).join('') || kosong('bi-gear-wide-connected', state.data.part.length ? 'Tidak ada part yang cocok.' : 'Belum ada part di katalog.', 'formPart', 'Tambah part');
  }

  /* ---------- Tools bag ---------- */
  function tools() {
    $('tools').innerHTML = kepala('Tools bag', tombolIkon('formTools', 'bi-plus-lg', 'Tambah alat')) + `
      <div class="badan"><div class="panel" id="kemajuanTools"></div>
        <div class="saring"><input type="search" data-cari="tools" value="${aman(state.cariTools)}" placeholder="Cari alat" aria-label="Cari alat">
        <div class="chip">${[['semua', 'Semua'], ['Belum', 'Belum ada'], ['Segera', 'Beli segera'], ['OK', 'Sudah ada']].map(([v, t]) => `<button type="button" data-aksi="saringTools" data-nilai="${v}" aria-pressed="${state.saringTools === v}">${t}</button>`).join('')}</div></div>
        <div id="hasilTools" style="display:grid;gap:26px"></div></div>`;
    hasilTools();
  }

  function hasilTools() {
    const semua = state.data.tools;
    const ada = semua.filter((t) => t.tersedia === 'OK').length;
    $('kemajuanTools').innerHTML = `<div class="nilai angka">${ada} dari ${semua.length}</div><div class="redup">alat sudah tersedia</div><div class="kemajuan"><div style="width:${semua.length ? (ada / semua.length) * 100 : 0}%"></div></div>`;
    const s = state.saringTools;
    const daftar = semua.filter((t) => (s === 'semua' || t.tersedia === s || (s === 'Segera' && t.prioritas === 'Segera' && t.tersedia !== 'OK')) && cocok(state.cariTools, t.nama, t.kelompok));
    $('hasilTools').innerHTML = perKelompok(daftar).map(([nama, isi]) => `
      <div><div class="bagian-kepala"><h2>${aman(nama)}</h2></div><div class="daftar">${isi.map((t) => `
        <div class="item">
          <button type="button" class="cek" role="checkbox" aria-checked="${t.tersedia === 'OK'}" aria-label="${aman(t.nama)} tersedia" data-aksi="tandaiAlat" data-id="${aman(t.id)}"><i class="bi bi-check-lg"></i></button>
          <span class="item-teks"><b>${aman(t.nama)}</b><span>${aman(t.qty)}</span></span>
          ${t.prioritas === 'Segera' && t.tersedia !== 'OK' ? '<span class="lencana segera">Segera</span>' : ''}
          ${tombolIkon('formTools', 'bi-pencil', 'Ubah ' + aman(t.nama), `data-id="${aman(t.id)}"`)}
        </div>`).join('')}</div></div>`).join('') || kosong('bi-tools', 'Tidak ada alat di daftar ini.');
  }

  /** Centang langsung berubah di layar, lalu disimpan di belakang. */
  async function tandaiAlat(id) {
    const alat = state.data.tools.find((t) => t.id === id);
    const semula = alat.tersedia;
    alat.tersedia = semula === 'OK' ? 'Belum' : 'OK';
    hasilTools();
    state.alatMenunggu++;
    try {
      const r = await server('simpanData', 'Tools', { ...alat });
      if (state.alatMenunggu === 1) { state.data.tools = r.data.tools; ingatan.simpan('data', JSON.stringify(state.data)); }
    } catch (e) {
      const kini = state.data.tools.find((t) => t.id === id);
      if (kini) kini.tersedia = semula;
      pesan(e.message, true);
    } finally {
      state.alatMenunggu--;
      if (state.halaman === 'tools') hasilTools();
    }
  }

  /* ---------- Pengaturan ---------- */
  function pengaturan() {
    const c = state.data.config;
    $('pengaturan').innerHTML = kepala('Pengaturan', tombolIkon('tema', document.documentElement.dataset.theme === 'dark' ? 'bi-sun' : 'bi-moon-stars', 'Ganti tema')) + `
      <div class="badan dua-kolom">
        <div><div class="bagian-kepala"><h2>Kendaraan</h2><button type="button" class="tautan" data-aksi="kendaraan">Tambah</button></div>
          <div class="daftar">${state.data.kendaraan.map((k) => `<button type="button" class="item" data-aksi="kendaraan" data-id="${aman(k.id)}"><i class="bi ${ikonKendaraan(k)}"></i><span class="item-teks"><b>${aman(k.nama)}</b><span>${aman([k.plat, k.merekTipe, k.tahun].filter(Boolean).join(' · ') || 'Lengkapi plat dan tipe')}</span></span><i class="bi bi-pencil"></i></button>`).join('')}</div></div>
        <div><div class="bagian-kepala"><h2>Pengingat dan aplikasi</h2></div>
          <form class="panel" id="formPengaturan" novalidate>
            ${isian('APP_NAME', 'Nama aplikasi', c.APP_NAME, 'maxlength="40"')}
            ${isian('EMAIL', 'Email penerima pengingat', c.EMAIL, 'type="email" inputmode="email"')}
            <div class="isian"><label for="f_PENGINGAT_AKTIF">Email pengingat</label><select id="f_PENGINGAT_AKTIF" name="PENGINGAT_AKTIF">${opsi([['ya', 'Aktif'], ['tidak', 'Mati']], c.PENGINGAT_AKTIF)}</select></div>
            <div class="dua">${isian('BATAS_KM', 'Ingatkan saat sisa KM', ribuan(c.BATAS_KM), 'data-angka inputmode="numeric"')}${isian('BATAS_HARI', 'Ingatkan saat sisa hari', ribuan(c.BATAS_HARI), 'data-angka inputmode="numeric"')}</div>
            <div class="baris-tombol"><button type="button" class="btn-kedua" data-aksi="tesEmail">Tes email</button><button type="submit" class="btn-utama">Simpan</button></div>
          </form></div>
        <div><div class="bagian-kepala"><h2>Data</h2></div>
          <a class="item" style="color:inherit;text-decoration:none" href="${aman(state.data.spreadsheetUrl)}" target="_blank" rel="noopener"><i class="bi bi-file-earmark-spreadsheet"></i><span class="item-teks"><b>Buka spreadsheet</b><span>Unduh Excel atau PDF dari menu File</span></span><i class="bi bi-box-arrow-up-right"></i></a></div>
        <div><div class="bagian-kepala"><h2>Versi</h2></div><div class="daftar">
          <button type="button" class="item" data-aksi="muatHalaman"><i class="bi bi-phone"></i><span class="item-teks"><b>Aplikasi ${VERSI}</b><span>${tglTeks(TANGGAL_VERSI)}</span><span id="versiAplikasi">Memeriksa versi terbaru</span></span><i class="bi bi-arrow-clockwise"></i></button>
          <div class="item"><i class="bi bi-cloud-check"></i><span class="item-teks"><b>Server ${aman(state.data.versi || 'lama')}</b>${serverLama() ? `<span class="teks-masalah">Kode.gs belum diperbarui ke versi ${VERSI_SERVER}</span>` : '<span class="teks-aman">Sudah sesuai dengan aplikasi</span>'}</span></div>
        </div></div>
        <div><div class="bagian-kepala"><h2>Keamanan</h2></div><div class="daftar">
          <button type="button" class="item" data-aksi="gantiPin"><i class="bi bi-key"></i><span class="item-teks"><b>Ganti PIN</b><span>Perangkat lain harus masuk ulang</span></span></button>
          <button type="button" class="item" data-aksi="keluar"><i class="bi bi-box-arrow-left"></i><span class="item-teks"><b>Keluar dari perangkat ini</b><span>PIN diminta lagi saat dibuka</span></span></button>
        </div></div>
      </div>`;
    gambarVersi();
  }

  /* ---------- Dialog dan form ---------- */
  const isian = (nama, label, nilai = '', atribut = '') => `<div class="isian"><label for="f_${nama}">${label}</label><input id="f_${nama}" name="${nama}" value="${aman(nilai)}" ${atribut}></div>`;
  const dialog = { kotak: null, simpan: null, berubah: false, terbuka: false, tampil: false, tutupNanti: false };

  function bukaDialog({ judul, isi, kaki, simpan }) {
    $('dialogJudul').textContent = judul;
    $('dialogIsi').innerHTML = isi;
    $('dialogIsi').scrollTop = 0;
    $('dialogKaki').innerHTML = kaki;
    $('dialogKaki').hidden = !kaki;
    dialog.simpan = simpan || null;
    dialog.berubah = false;
    if (!(history.state && history.state.dialog)) history.pushState({ halaman: state.halaman, dialog: true }, '');
    dialog.terbuka = true;
    dialog.kotak.show();
  }

  /** Dipakai saat satu form berpindah ke form lain, supaya isian yang sudah diubah tidak hilang diam-diam. */
  const bolehGanti = async () => !dialog.berubah || konfirmasi('Perubahan di form ini belum disimpan. Tetap lanjut?', 'Lanjut');

  const kakiForm = (hapus) => `<div class="baris-tombol" style="width:100%">${hapus ? `<button type="button" class="btn-bahaya" data-aksi="${hapus}">Hapus</button>` : ''}<button type="submit" class="btn-utama">Simpan</button></div>`;

  function galat(input, teks) {
    input.classList.add('salah');
    input.setAttribute('aria-invalid', 'true');
    input.closest('.isian').insertAdjacentHTML('beforeend', `<div class="galat">${aman(teks)}</div>`);
  }
  function bersihkanGalat(wadah) {
    wadah.querySelectorAll('.galat').forEach((g) => g.remove());
    wadah.querySelectorAll('.salah').forEach((i) => { i.classList.remove('salah'); i.removeAttribute('aria-invalid'); });
  }
  /** Fokus ke isian pertama yang salah. Mengembalikan true jika semua benar. */
  function lolos(wadah) {
    const salah = wadah.querySelector('.salah');
    if (salah) { salah.focus(); salah.scrollIntoView({ block: 'center' }); }
    return !salah;
  }

  function konfirmasi(teks, tombol = 'Hapus') {
    return new Promise((jawab) => {
      const sebelumnya = document.activeElement;
      const tutup = (hasil) => {
        $('konfirmasi').hidden = true;
        document.removeEventListener('keydown', esc, true);
        document.removeEventListener('focusin', jaga, true);
        if (sebelumnya) sebelumnya.focus();
        jawab(hasil);
      };
      const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); tutup(false); } };
      // Mencegah dialog Bootstrap merebut fokus dari kotak konfirmasi.
      const jaga = (e) => { if ($('konfirmasi').contains(e.target)) e.stopImmediatePropagation(); };
      $('konfirmasiTeks').textContent = teks;
      $('konfirmasiYa').textContent = tombol;
      $('konfirmasi').hidden = false;
      document.addEventListener('keydown', esc, true);
      document.addEventListener('focusin', jaga, true);
      $('konfirmasiYa').onclick = () => tutup(true);
      $('konfirmasiBatal').onclick = () => tutup(false);
      $('konfirmasiBatal').focus();
    });
  }

  /** Menyimpan ke server, memperbarui layar, lalu menutup dialog. */
  async function kirim(teks, fungsi, ...isi) {
    const tombol = document.querySelectorAll('#dialogKaki button, #formPengaturan button');
    tombol.forEach((b) => { b.disabled = true; });
    try {
      const r = await denganProses(teks, () => server(fungsi, ...isi));
      dialog.berubah = false;
      dialog.kotak.hide();
      terapkan(r.data);
      pesan(r.message);
      return true;
    } catch (e) {
      pesan(e.message, true);
      return false;
    } finally {
      tombol.forEach((b) => { b.disabled = false; });
    }
  }

  /* Form catat service */
  const form = { kunjunganId: '', idBaru: '', nota: '', hapusNota: false, notaLama: '' };

  function barisRincian(r = {}) {
    const u = Math.random().toString(36).slice(2, 8);
    const f = (nama, label, nilai, atribut) => `<div class="isian"><label for="${nama}_${u}">${label}</label><input id="${nama}_${u}" data-f="${nama}" value="${aman(nilai ?? '')}" ${atribut || ''}></div>`;
    const angka = (n) => (n === null || n === undefined ? '' : ribuan(n));
    return `<div class="rincian">
      <div class="rincian-kepala"><span data-nomor></span><button type="button" class="tombol-ikon" data-aksi="hapusRincian" aria-label="Hapus rincian"><i class="bi bi-trash3"></i></button></div>
      ${f('rincian', 'Rincian', r.rincian, 'maxlength="200" placeholder="Contoh: Oli KIXX 10-40 7L" autocomplete="off"')}
      <div class="dua">
        ${f('nominal', 'Nominal (Rp)', angka(r.nominal), 'data-angka inputmode="numeric" placeholder="0"')}
        <div class="isian"><label for="tipe_${u}">Jenis</label><select id="tipe_${u}" data-f="tipe">${opsi([['Part', 'Part'], ['Jasa', 'Jasa']], r.tipe || 'Part')}</select></div>
      </div>
      ${f('perawatan', 'Jenis perawatan', r.perawatan, 'list="daftarPerawatan" maxlength="60" placeholder="Isi jika diganti berkala" autocomplete="off"')}
      <div class="dua">
        ${f('kmBerikut', 'Ganti lagi di KM', angka(r.kmBerikut), 'data-angka inputmode="numeric"')}
        ${f('tglBerikut', 'atau tanggal', r.tglBerikut, 'type="date"')}
      </div>
      <div class="pintas">${[5000, 10000, 20000].map((n) => `<button type="button" data-aksi="tambahKm" data-n="${n}">+${ribuan(n)} KM</button>`).join('')}${[6, 12].map((n) => `<button type="button" data-aksi="tambahBulan" data-n="${n}">+${n} bulan</button>`).join('')}</div>
      ${f('keterangan', 'Keterangan', r.keterangan, 'maxlength="300"')}
    </div>`;
  }

  function formService(kunjunganId, contoh) {
    if (!state.data) return;
    if (!state.data.kendaraan.length) { formKendaraan(); return; }
    const lama = kunjunganId ? state.data.service.filter((s) => s.kunjunganId === kunjunganId) : [];
    const s = lama[0] || { kendaraanId: kendaraanAktif().id, tanggal: hariIni(), km: null, bengkel: '', notaId: '' };
    Object.assign(form, { kunjunganId: lama.length ? kunjunganId : '', idBaru: lama.length ? '' : crypto.randomUUID(), nota: '', hapusNota: false, notaLama: s.notaId });
    bukaDialog({
      judul: lama.length ? 'Ubah catatan' : 'Catat service',
      isi: `
        <div class="isian"><label for="f_kendaraanId">Kendaraan</label><select id="f_kendaraanId">${opsi(state.data.kendaraan.map((k) => [k.id, k.nama + (k.plat ? ' · ' + k.plat : '')]), s.kendaraanId)}</select></div>
        <div class="dua">
          ${isian('tanggal', 'Tanggal', s.tanggal, 'type="date"')}
          ${isian('km', 'KM saat service', s.km === null ? '' : ribuan(s.km), 'data-angka inputmode="numeric"')}
        </div>
        ${isian('bengkel', 'Bengkel', s.bengkel, 'list="daftarBengkel" maxlength="100" placeholder="Boleh dikosongkan" autocomplete="off"')}
        <h2 style="margin:6px 0 10px">Rincian part dan jasa</h2>
        <div id="daftarRincian">${(lama.length ? lama : [contoh || {}]).map(barisRincian).join('')}</div>
        <button type="button" class="btn-kedua" style="width:100%;margin-bottom:18px" data-aksi="tambahRincian"><i class="bi bi-plus-lg"></i>Tambah rincian</button>
        <div class="isian"><span class="label">Foto nota</span><div id="wadahNota"></div><input type="file" id="fileNota" accept="image/*" hidden></div>`,
      kaki: `<div class="total"><span>Total</span><b class="angka" id="totalService"></b></div>${kakiForm(lama.length ? 'hapusKunjungan' : '')}`,
      simpan: simpanService
    });
    segarkanRincian();
    gambarNota();
  }

  /** Mengubah satu kartu jadwal tanpa membuka rincian lain dari service yang sama. */
  function formRincian(id) {
    const s = state.data.service.find((x) => x.id === id);
    if (!s) return;
    bukaDialog({
      judul: s.perawatan || s.rincian,
      isi: `<p class="redup" style="margin-bottom:12px">Terakhir ${tglTeks(s.tanggal)}${s.km !== null ? ' di KM ' + ribuan(s.km) : ''}</p>
        <button type="button" class="btn-kedua" style="width:100%;margin-bottom:16px" data-aksi="sudahDiganti" data-id="${aman(s.id)}"><i class="bi bi-arrow-repeat"></i>Sudah diganti, catat yang baru</button>
        <input type="hidden" id="f_km" value="${s.km === null ? '' : s.km}"><input type="hidden" id="f_tanggal" value="${aman(s.tanggal)}">
        <div class="tunggal">${barisRincian(s)}</div>
        <button type="button" class="tautan" data-aksi="ubahKunjungan" data-id="${aman(s.kunjunganId)}">Buka semua rincian service ini</button>`,
      kaki: kakiForm(),
      simpan: () => {
        bersihkanGalat($('dialogIsi'));
        const it = bacaRincian($('dialogIsi').querySelector('.rincian'), s.km, s.tanggal);
        if (lolos($('dialogIsi'))) kirim('Menyimpan perubahan', 'simpanRincian', { id: s.id, ...it });
      }
    });
  }

  function segarkanRincian() {
    if (!$('totalService')) return;
    const baris = [...document.querySelectorAll('#daftarRincian .rincian')];
    baris.forEach((b, i) => {
      b.querySelector('[data-nomor]').textContent = `Rincian ${i + 1}`;
      b.querySelector('[data-aksi="hapusRincian"]').hidden = baris.length === 1;
    });
    $('totalService').textContent = rupiah(baris.reduce((t, b) => t + (angkaDari(b.querySelector('[data-f="nominal"]').value) || 0), 0));
  }

  function gambarNota() {
    const ada = form.nota || (form.notaLama && !form.hapusNota);
    $('wadahNota').innerHTML = `${form.nota ? `<img class="nota-pratinjau" src="${form.nota}" alt="Foto nota yang dipilih">` : ''}
      <div class="baris-tombol"><button type="button" class="btn-kedua" data-aksi="pilihNota"><i class="bi bi-camera"></i>${ada ? 'Ganti foto' : 'Tambah foto'}</button>
      ${ada ? '<button type="button" class="btn-bahaya" data-aksi="lepasNota">Lepas foto</button>' : ''}</div>`;
  }

  /** Mengecilkan foto di perangkat agar unggahan cepat. */
  async function kecilkanFoto(file) {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      const skala = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
      const kanvas = document.createElement('canvas');
      kanvas.width = Math.round(img.naturalWidth * skala);
      kanvas.height = Math.round(img.naturalHeight * skala);
      kanvas.getContext('2d').drawImage(img, 0, 0, kanvas.width, kanvas.height);
      return kanvas.toDataURL('image/jpeg', 0.8);
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function tebakPerawatan(teks) {
    const t = teks.toLowerCase();
    const aturan = [[/gardan/, 'Oli gardan'], [/oli.*(matic|matik)/, 'Oli matic'], [/filter oli/, 'Filter oli'], [/filter solar/, 'Filter solar'], [/filter udara/, 'Filter udara'],
      [/minyak rem/, 'Minyak rem'], [/coolant|air radiator/, 'Coolant'], [/van ?belt/, 'Van belt'], [/\b(accu|aki)\b/, 'Aki'], [/\bbusi\b/, 'Busi'], [/^(ganti )?oli\b/, 'Oli mesin']];
    const kena = !/^(jasa|seal|selang|packing)/.test(t) && aturan.find(([pola]) => pola.test(t));
    return kena ? kena[1] : '';
  }

  /** Membaca satu kotak rincian dan menandai isian yang salah. */
  function bacaRincian(b, km, tanggal) {
    const el = (n) => b.querySelector(`[data-f="${n}"]`);
    const it = {
      rincian: el('rincian').value.trim(), nominal: angkaDari(el('nominal').value), tipe: el('tipe').value, perawatan: el('perawatan').value.trim(),
      kmBerikut: angkaDari(el('kmBerikut').value), tglBerikut: el('tglBerikut').value, keterangan: el('keterangan').value.trim()
    };
    if (!it.rincian) galat(el('rincian'), 'Isi nama part atau jasa.');
    if (it.nominal === null) galat(el('nominal'), 'Isi nominal, atau 0 jika gratis.');
    if (it.kmBerikut !== null && km !== null && it.kmBerikut <= km) galat(el('kmBerikut'), 'Harus lebih besar dari KM saat service.');
    if (it.tglBerikut && tanggal && it.tglBerikut <= tanggal) galat(el('tglBerikut'), 'Harus setelah tanggal service.');
    return it;
  }

  async function simpanService() {
    const wadah = $('dialogIsi');
    bersihkanGalat(wadah);
    const tanggal = $('f_tanggal').value;
    const km = angkaDari($('f_km').value);
    if (!tanggal) galat($('f_tanggal'), 'Isi tanggal service.');
    const items = [...document.querySelectorAll('#daftarRincian .rincian')].map((b) => bacaRincian(b, km, tanggal));
    if (!lolos(wadah)) return;
    const kendaraanId = $('f_kendaraanId').value;
    const berhasil = await kirim('Menyimpan catatan', 'simpanKunjungan', {
      kunjunganId: form.kunjunganId, idBaru: form.idBaru, kendaraanId, tanggal, km, bengkel: $('f_bengkel').value.trim(), nota: form.nota, hapusNota: form.hapusNota, items
    });
    if (berhasil && kendaraanId !== state.kendaraanId) gantiKendaraan(kendaraanId);
  }

  /* Form isi BBM */
  const isiBbm = { pengisianId: '', idBaru: '' };

  function barisBbm(b = {}) {
    const u = Math.random().toString(36).slice(2, 8);
    return `<div class="rincian">
      <div class="rincian-kepala"><span data-nomor></span><button type="button" class="tombol-ikon" data-aksi="hapusJenisBbm" aria-label="Hapus jenis BBM"><i class="bi bi-trash3"></i></button></div>
      <div class="isian"><label for="jenis_${u}">Jenis BBM</label><input id="jenis_${u}" data-b="jenis" list="daftarBbm" maxlength="40" autocomplete="off" placeholder="Contoh: Bio Solar" value="${aman(b.jenis || '')}"></div>
      <div class="dua">
        <div class="isian"><label for="liter_${u}">Jumlah liter</label><input id="liter_${u}" data-b="liter" inputmode="decimal" autocomplete="off" placeholder="30,5" value="${b.liter ? String(b.liter).replace('.', ',') : ''}"></div>
        <div class="isian"><label for="biaya_${u}">Biaya (Rp)</label><input id="biaya_${u}" data-b="biaya" data-angka inputmode="numeric" autocomplete="off" placeholder="0" value="${b.biaya || b.biaya === 0 ? ribuan(b.biaya) : ''}"></div>
      </div></div>`;
  }

  function formBbm(id) {
    const k = state.data && kendaraanAktif();
    if (!k) { if (state.data) formKendaraan(); return; }
    const daftar = daftarPengisian(k.id);
    const lama = id ? daftar.find((p) => p.pengisianId === id) : null;
    const terakhir = daftar[daftar.length - 1];
    Object.assign(isiBbm, { pengisianId: lama ? id : '', idBaru: lama ? '' : crypto.randomUUID() });
    // Jenis BBM terakhir ditawarkan lagi. Jenis yang liter dan biayanya kosong tidak ikut disimpan.
    const items = lama ? lama.items : terakhir ? terakhir.items.map((i) => ({ jenis: i.jenis })) : [{}];
    const jenis = [...new Set([...state.data.bbm.map((b) => b.jenis), ...JENIS_BBM])];
    bukaDialog({
      judul: lama ? 'Ubah isi BBM' : 'Catat isi BBM',
      isi: `<p class="redup" style="margin-bottom:14px">${aman(k.nama)}${terakhir && !lama ? ` · terakhir di KM ${ribuan(terakhir.odometer)}` : ''}</p>
        <div class="dua">${isian('tanggal', 'Tanggal', lama ? lama.tanggal : hariIni(), 'type="date"')}${isian('odometer', 'Odometer (KM)', lama ? ribuan(lama.odometer) : '', 'data-angka inputmode="numeric" autocomplete="off"')}</div>
        <div id="daftarJenisBbm">${items.map(barisBbm).join('')}</div>
        <button type="button" class="btn-kedua" style="width:100%;margin-bottom:18px" data-aksi="tambahJenisBbm"><i class="bi bi-plus-lg"></i>Tambah jenis BBM (campuran)</button>
        ${isianPilih('penuh', 'Diisi sampai penuh?', [['Ya', 'Ya, penuh'], ['Tidak', 'Tidak penuh']], lama ? lama.penuh : 'Ya')}
        ${isian('catatan', 'Catatan', lama ? lama.catatan : '', 'maxlength="300"')}
        <datalist id="daftarBbm">${jenis.map((n) => `<option value="${aman(n)}">`).join('')}</datalist>`,
      kaki: `<div class="total"><span class="angka" id="totalLiter"></span><b class="angka" id="totalBbm"></b></div>${kakiForm(lama ? 'hapusPengisian' : '')}`,
      simpan: () => simpanBbm(k.id)
    });
    segarkanBbm();
  }

  function segarkanBbm() {
    const baris = [...document.querySelectorAll('#daftarJenisBbm .rincian')];
    const ambil = (b, n) => b.querySelector(`[data-b="${n}"]`).value;
    baris.forEach((b, i) => {
      b.querySelector('[data-nomor]').textContent = baris.length > 1 ? `BBM ${i + 1}` : 'BBM';
      b.querySelector('[data-aksi="hapusJenisBbm"]').hidden = baris.length === 1;
    });
    $('totalLiter').textContent = `Total ${desimal(baris.reduce((t, b) => t + (desimalDari(ambil(b, 'liter')) || 0), 0))} liter`;
    $('totalBbm').textContent = rupiah(baris.reduce((t, b) => t + (angkaDari(ambil(b, 'biaya')) || 0), 0));
  }

  function simpanBbm(kendaraanId) {
    const wadah = $('dialogIsi');
    bersihkanGalat(wadah);
    const odometer = angkaDari($('f_odometer').value);
    if (!$('f_tanggal').value) galat($('f_tanggal'), 'Isi tanggal pengisian.');
    if (!odometer) galat($('f_odometer'), 'Isi odometer saat mengisi BBM.');
    const baris = [...document.querySelectorAll('#daftarJenisBbm .rincian')].map((b) => Object.fromEntries(['jenis', 'liter', 'biaya'].map((n) => [n, b.querySelector(`[data-b="${n}"]`)])));
    const terisi = baris.filter((b) => b.liter.value.trim() || b.biaya.value.trim());
    const items = (terisi.length ? terisi : baris.slice(0, 1)).map((b) => {
      const it = { jenis: b.jenis.value.trim(), liter: desimalDari(b.liter.value), biaya: angkaDari(b.biaya.value) };
      if (!it.jenis) galat(b.jenis, 'Isi jenis BBM.');
      if (!it.liter || it.liter >= 1000) galat(b.liter, 'Isi liter, contoh 30,5.');
      if (it.biaya === null) galat(b.biaya, 'Isi biayanya.');
      return it;
    });
    if (!lolos(wadah)) return;
    kirim('Menyimpan BBM', 'simpanPengisian', {
      pengisianId: isiBbm.pengisianId, idBaru: isiBbm.idBaru, kendaraanId, tanggal: $('f_tanggal').value, odometer, penuh: $('f_penuh').value, catatan: $('f_catatan').value.trim(), items
    });
  }

  function gantiKendaraan(id) {
    state.kendaraanId = id;
    ingatan.simpan('kendaraan', id);
    gambar();
  }

  function formKm() {
    const k = state.data && kendaraanAktif();
    if (!k) { if (state.data) formKendaraan(); return; }
    bukaDialog({
      judul: 'Isi KM ' + k.nama,
      isi: isian('kmBaru', 'KM di speedometer sekarang', k.kmTerakhir === null ? '' : ribuan(k.kmTerakhir), 'data-angka inputmode="numeric" autocomplete="off"') + '<p class="redup">KM ini dipakai untuk menghitung sisa jarak ke penggantian berikutnya.</p>',
      kaki: kakiForm(),
      simpan: async () => {
        bersihkanGalat($('dialogIsi'));
        const km = angkaDari($('f_kmBaru').value);
        if (km === null) galat($('f_kmBaru'), 'Isi KM kendaraan.');
        if (!lolos($('dialogIsi'))) return;
        if (km < (k.kmTerakhir || 0) && !(await konfirmasi(`KM baru lebih kecil dari KM terakhir (${ribuan(k.kmTerakhir)}). Tetap simpan?`, 'Tetap simpan'))) return;
        kirim('Menyimpan KM', 'perbaruiKm', k.id, km);
      }
    });
  }

  /** Form sederhana untuk kendaraan, part, dan alat. */
  function formData(nama, id, { judul, label, kolom, wajib }) {
    const lama = id ? state.data[nama === 'Kendaraan' ? 'kendaraan' : nama.toLowerCase()].find((d) => d.id === id) : null;
    bukaDialog({
      judul: `${lama ? 'Ubah' : 'Tambah'} ${judul}`,
      isi: kolom(lama || {}),
      kaki: kakiForm(lama ? 'hapusData' : ''),
      simpan: () => {
        bersihkanGalat($('dialogIsi'));
        if (!$('f_' + wajib).value.trim()) galat($('f_' + wajib), `Isi ${label}.`);
        if (!lolos($('dialogIsi'))) return;
        const isi = { id: lama ? id : '' };
        $('dialogIsi').querySelectorAll('[name]').forEach((el) => { isi[el.name] = 'angka' in el.dataset ? angkaDari(el.value) : el.value.trim(); });
        kirim('Menyimpan', 'simpanData', nama, isi);
      }
    });
    dialog.hapus = lama ? { nama, id, judul: lama.nama } : null;
  }

  const isianPilih = (nama, label, daftar, nilai) => `<div class="isian"><label for="f_${nama}">${label}</label><select id="f_${nama}" name="${nama}">${opsi(daftar, nilai)}</select></div>`;
  const isianKelompok = (sumber, nilai) => isian('kelompok', 'Kelompok', nilai, 'list="daftarKelompok" maxlength="40" autocomplete="off"') +
    `<datalist id="daftarKelompok">${[...new Set(sumber.map((s) => s.kelompok))].map((k) => `<option value="${aman(k)}">`).join('')}</datalist>`;

  function formKendaraan(id) {
    if (!state.data) return;
    formData('Kendaraan', id, {
      judul: 'kendaraan', label: 'nama kendaraan', wajib: 'nama',
      kolom: (k) => isian('nama', 'Nama kendaraan', k.nama, 'maxlength="60" placeholder="Contoh: Motor harian"') +
        '<div class="dua">' + isianPilih('jenis', 'Jenis', [['Mobil', 'Mobil'], ['Motor', 'Motor']], k.jenis || 'Mobil') + isian('plat', 'Plat nomor', k.plat, 'maxlength="15" autocapitalize="characters"') +
        isian('merekTipe', 'Merek dan tipe', k.merekTipe, 'maxlength="80"') + isian('tahun', 'Tahun', k.tahun, 'inputmode="numeric" maxlength="4"') + '</div>' +
        isian('kmTerakhir', 'KM sekarang', k.kmTerakhir === null || k.kmTerakhir === undefined ? '' : ribuan(k.kmTerakhir), 'data-angka inputmode="numeric"') + isian('catatan', 'Catatan', k.catatan, 'maxlength="300"')
    });
  }
  function formPart(id) {
    formData('Part', id, {
      judul: 'part', label: 'nama part', wajib: 'nama',
      kolom: (p) => isian('nama', 'Nama part', p.nama, 'maxlength="100"') + isian('jenisMerk', 'Jenis / merek yang cocok', p.jenisMerk, 'maxlength="120"') +
        isian('partNumber', 'Part number / spesifikasi', p.partNumber, 'maxlength="60"') + isianKelompok(state.data.part, p.kelompok) + isian('catatan', 'Catatan', p.catatan, 'maxlength="300"')
    });
  }
  function formTools(id) {
    formData('Tools', id, {
      judul: 'alat', label: 'nama alat', wajib: 'nama',
      kolom: (t) => isian('nama', 'Nama alat', t.nama, 'maxlength="100"') + '<div class="dua">' + isian('qty', 'Jumlah', t.qty || '1', 'maxlength="20"') + isianKelompok(state.data.tools, t.kelompok) +
        isianPilih('tersedia', 'Tersedia', [['Belum', 'Belum'], ['OK', 'OK']], t.tersedia || 'Belum') + isianPilih('prioritas', 'Prioritas beli', [['', 'Biasa'], ['Segera', 'Segera']], t.prioritas || '') + '</div>'
    });
  }

  async function lihatNota(id) {
    try {
      const r = await denganProses('Membuka foto', () => server('ambilNota', id));
      bukaDialog({
        judul: 'Foto nota', isi: `<img class="nota-penuh" src="${aman(r.data.url)}" alt="Foto nota">`,
        kaki: `<div class="baris-tombol" style="width:100%"><button type="button" class="btn-kedua" data-bs-dismiss="modal">Tutup</button><a class="btn-utama" href="${aman(r.data.url)}" download="${aman(r.data.nama)}">Unduh</a></div>`
      });
    } catch (e) { pesan(e.message, true); }
  }

  /* ---------- PIN ---------- */
  const isianPin = (nama, label, bantuan) => isian(nama, label, '', `type="password" inputmode="numeric" maxlength="12" autocomplete="${bantuan}"`);

  function formGantiPin() {
    bukaDialog({
      judul: 'Ganti PIN',
      isi: isianPin('pinLama', 'PIN sekarang', 'current-password') + isianPin('pinBaru', 'PIN baru (4 sampai 12 angka)', 'new-password') + isianPin('pinUlang', 'Ulangi PIN baru', 'new-password'),
      kaki: kakiForm(),
      simpan: async () => {
        bersihkanGalat($('dialogIsi'));
        if (!$('f_pinLama').value) galat($('f_pinLama'), 'Isi PIN sekarang.');
        if (!/^\d{4,12}$/.test($('f_pinBaru').value)) galat($('f_pinBaru'), 'Isi 4 sampai 12 angka.');
        else if ($('f_pinBaru').value !== $('f_pinUlang').value) galat($('f_pinUlang'), 'Belum sama dengan PIN baru.');
        if (!lolos($('dialogIsi'))) return;
        try {
          const r = await denganProses('Mengganti PIN', () => server('gantiPin', $('f_pinLama').value, $('f_pinBaru').value));
          dialog.berubah = false;
          dialog.kotak.hide();
          pesan(r.message);
        } catch (e) { pesan(e.message, true); }
      }
    });
  }

  /** Kembali ke layar masuk dan menghapus semua data dari perangkat ini. */
  function mintaPin() {
    state.token = '';
    state.data = null;
    cekLokal.clear();
    ingatan.hapus('token');
    ingatan.hapus('data');
    dialog.berubah = false;
    dialog.kotak.hide();
    $('aplikasi').hidden = true;
    $('layarMasuk').hidden = false;
    $('layarMasuk').classList.remove('pergi');
    $('isianPin').hidden = false;
  }

  function bukaAplikasi() {
    $('aplikasi').hidden = false;
    $('layarMasuk').classList.add('pergi');
    setTimeout(() => { if (state.token) $('layarMasuk').hidden = true; }, 400);
    tampilkan(state.halaman);
  }

  async function masuk() {
    if (state.token) { bukaAplikasi(); return; }
    const info = $('infoMasuk');
    const pin = $('pin').value.trim();
    if (!/^\d{4,12}$/.test(pin)) { info.textContent = 'Isi PIN Anda, minimal 4 angka.'; $('pin').focus(); return; }
    $('tombolMasuk').disabled = true;
    info.textContent = 'Memeriksa PIN...';
    try {
      const r = await server('masuk', pin);
      state.token = r.data.token;
      ingatan.simpan('token', state.token);
      $('pin').value = '';
      info.textContent = '';
      $('isianPin').hidden = true;
      bukaAplikasi();
      muat();
    } catch (e) {
      info.textContent = e.message;
      $('pin').select();
    } finally {
      $('tombolMasuk').disabled = false;
    }
  }

  /* ---------- Tema ---------- */
  function pasangTema(tema) {
    document.documentElement.dataset.theme = tema;
    document.documentElement.dataset.bsTheme = tema;
    ingatan.simpan('tema', tema);
  }

  /* ---------- Semua aksi tombol ---------- */
  const aksi = {
    muatUlang() { gambar(); muat(); },
    buka(el) { navigateTo(el.dataset.ke); },
    tema() { pasangTema(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); gambar(); },
    catat() { formService(); },
    async ubahKunjungan(el) { if (await bolehGanti()) formService(el.dataset.id); },
    cetakKunjungan(el) {
      if (typeof window.print !== 'function') { pesan('Browser ini tidak bisa mencetak. Buka aplikasi lewat Chrome.', true); return; }
      formCetak(el.dataset.id);
    },
    ubahRincian(el) { formRincian(el.dataset.id); },
    async sudahDiganti(el) {
      if (!(await bolehGanti())) return;
      const s = state.data.service.find((x) => x.id === el.dataset.id);
      formService('', { rincian: s.rincian, perawatan: s.perawatan, tipe: s.tipe });
    },
    tabJadwal(el) { state.tabJadwal = el.dataset.nilai; jadwal(); },
    bukaBerkala() { state.tabJadwal = 'berkala'; navigateTo('jadwal'); },
    bukaSurat() { state.tabJadwal = 'surat'; navigateTo('jadwal'); },
    formSurat(el) { formSurat(el.dataset.jenis, el.dataset.kendaraan); },
    perpanjangSurat(el) {
      const { jenis, tanggal } = el.dataset;
      // Masa berlaku SIM dihitung dari tanggal perpanjangan. Pajak dan plat mengikuti tanggal jatuh tempo lama.
      $('f_jatuhTempo').value = tambahTahun(jenis.startsWith('SIM') ? hariIni() : tanggal, JENIS_SURAT[jenis].tahun);
      dialog.berubah = true;
      $('petunjukSurat').textContent = 'Cocokkan tanggal ini dengan surat yang baru, lalu ketuk Simpan.';
    },
    async hapusSurat() {
      const h = dialog.hapus;
      if (await konfirmasi(`Hapus pengingat "${h.judul}"?`)) kirim('Menghapus', 'simpanSurat', { jenis: h.jenis, kendaraanId: h.kendaraanId, jatuhTempo: '' });
    },
    muatHalaman() { location.reload(); },
    bukaHarian() { state.tabJadwal = 'harian'; navigateTo('jadwal'); },
    async buatHarian() {
      try { const r = await denganProses('Membuat daftar', () => server('buatHarian', kendaraanAktif().id)); terapkan(r.data); } catch (e) { pesan(e.message, true); }
    },
    tandaiCek(el) {
      const { hasil } = hasilCek(el.dataset.id, hariIni());
      // Catatan masalah tidak dihapus lewat satu ketukan, jadi formnya yang dibuka.
      if (hasil === 'Masalah') formHarian(el.dataset.id);
      else catatCek([[el.dataset.id, hasil ? '' : 'OK']]);
    },
    semuaOk() { catatCek(hitungHarian(kendaraanAktif(), hariIni()).daftar.filter((h) => !h.cek.hasil).map((h) => [h.id, 'OK'])); },
    formHarian(el) { formHarian(el.dataset.id); },
    km() { formKm(); },
    kendaraan(el) { formKendaraan(el.dataset.id); },
    formBbm(el) { formBbm(el.dataset.id); },
    tambahJenisBbm() {
      $('daftarJenisBbm').insertAdjacentHTML('beforeend', barisBbm());
      segarkanBbm();
      $('daftarJenisBbm').lastElementChild.querySelector('input').focus();
      dialog.berubah = true;
    },
    hapusJenisBbm(el) { el.closest('.rincian').remove(); segarkanBbm(); dialog.berubah = true; },
    async hapusPengisian() { if (await konfirmasi('Hapus catatan isi BBM ini?')) kirim('Menghapus', 'hapusPengisian', isiBbm.pengisianId); },
    formPart(el) { formPart(el.dataset.id); },
    formTools(el) { formTools(el.dataset.id); },
    tandaiAlat(el) { tandaiAlat(el.dataset.id); },
    saringTools(el) { state.saringTools = el.dataset.nilai; document.querySelectorAll('.chip button').forEach((b) => b.setAttribute('aria-pressed', b === el)); hasilTools(); },
    lihatNota(el) { lihatNota(el.dataset.id); },
    tambahRincian() {
      $('daftarRincian').insertAdjacentHTML('beforeend', barisRincian());
      segarkanRincian();
      const baru = $('daftarRincian').lastElementChild;
      baru.scrollIntoView({ block: 'start' });
      baru.querySelector('input').focus();
      dialog.berubah = true;
    },
    hapusRincian(el) { el.closest('.rincian').remove(); segarkanRincian(); dialog.berubah = true; },
    tambahKm(el) {
      const dasar = angkaDari($('f_km').value);
      if (dasar === null) { pesan('Isi dulu KM saat service.', true); $('f_km').focus(); return; }
      el.closest('.rincian').querySelector('[data-f="kmBerikut"]').value = ribuan(dasar + Number(el.dataset.n));
      dialog.berubah = true;
    },
    tambahBulan(el) {
      if (!$('f_tanggal').value) { pesan('Isi dulu tanggal service.', true); $('f_tanggal').focus(); return; }
      el.closest('.rincian').querySelector('[data-f="tglBerikut"]').value = tambahBulan($('f_tanggal').value, Number(el.dataset.n));
      dialog.berubah = true;
    },
    pilihNota() { $('fileNota').click(); },
    lepasNota() { form.nota = ''; form.hapusNota = true; gambarNota(); dialog.berubah = true; },
    async hapusKunjungan() { if (await konfirmasi('Hapus catatan service ini beserta semua rinciannya?')) kirim('Menghapus', 'hapusKunjungan', form.kunjunganId); },
    async hapusData() { const h = dialog.hapus; if (await konfirmasi(`Hapus "${h.judul}"?`)) kirim('Menghapus', 'hapusData', h.nama, h.id); },
    gantiPin() { formGantiPin(); },
    async keluar() {
      if (!(await konfirmasi('Keluar dari perangkat ini?', 'Keluar'))) return;
      try { await denganProses('Keluar', () => server('keluar')); } catch (e) { /* tetap keluar walau server tidak terhubung */ }
      mintaPin();
    },
    pasang() { tawaranPasang.prompt(); tawaranPasang = null; $('tombolPasang').hidden = true; },
    async tesEmail() {
      try { const r = await denganProses('Mengirim email', () => server('kirimEmailTes')); pesan('Email tes terkirim ke ' + r.data); } catch (e) { pesan(e.message, true); }
    }
  };

  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-aksi]');
    if (el) { aksi[el.dataset.aksi](el); return; }
    const nav = e.target.closest('.navbawah [data-ke]');
    if (nav) {
      if (nav.dataset.ke === 'riwayat') state.riwayat = { cari: '', kendaraan: '', tahun: '', tipe: '' };
      navigateTo(nav.dataset.ke);
    }
  });

  document.addEventListener('input', (e) => {
    const el = e.target;
    if ('angka' in el.dataset) {
      // Titik ribuan dipasang sambil mengetik, posisi kursor dijaga.
      const sisa = el.value.slice(el.selectionStart).replace(/\D/g, '').length;
      const n = angkaDari(el.value);
      el.value = n === null ? '' : ribuan(n);
      let p = el.value.length;
      for (let i = 0; i < sisa && p > 0; p--) if (/\d/.test(el.value[p - 1])) i++;
      el.setSelectionRange(p, p);
    }
    if (el.closest('#dialogIsi') && !el.closest('[data-tanpa-simpan]')) dialog.berubah = true;
    if (el.classList.contains('salah')) bersihkanGalat(el.closest('.isian'));
    if (el.dataset.f === 'nominal') segarkanRincian();
    if (el.dataset.b) segarkanBbm();
    if (el.dataset.cari === 'riwayat') { state.riwayat.cari = el.value; hasilRiwayat(); }
    if (el.dataset.cari === 'part') { state.cariPart = el.value; hasilPart(); }
    if (el.dataset.cari === 'tools') { state.cariTools = el.value; hasilTools(); }
  });

  document.addEventListener('change', async (e) => {
    const el = e.target;
    if (el.dataset.ubah === 'kendaraan') gantiKendaraan(el.value);
    if (el.dataset.saring) { state.riwayat[el.dataset.saring] = el.value; hasilRiwayat(); }
    if (el.dataset.f === 'rincian') {
      const tujuan = el.closest('.rincian').querySelector('[data-f="perawatan"]');
      if (!tujuan.value) tujuan.value = tebakPerawatan(el.value);
    }
    if (el.id === 'fileNota' && el.files[0]) {
      try { form.nota = await kecilkanFoto(el.files[0]); form.hapusNota = false; gambarNota(); } catch (err) { pesan('Foto ini tidak bisa dibaca. Coba foto JPG atau PNG.', true); }
      el.value = '';
    }
  });

  document.addEventListener('submit', (e) => {
    e.preventDefault();
    if (e.target.id === 'formMasuk') masuk();
    if (e.target.id === 'dialogForm' && dialog.simpan) dialog.simpan();
    if (e.target.id === 'formPengaturan') {
      const isi = Object.fromEntries(new FormData(e.target));
      isi.BATAS_KM = angkaDari(isi.BATAS_KM);
      isi.BATAS_HARI = angkaDari(isi.BATAS_HARI);
      kirim('Menyimpan pengaturan', 'simpanPengaturan', isi);
    }
  });

  /* ---------- Mulai ---------- */
  dialog.kotak = new bootstrap.Modal($('dialog'), { backdrop: 'static' });
  $('dialog').addEventListener('hide.bs.modal', (e) => {
    if (!dialog.berubah) return;
    e.preventDefault();
    konfirmasi('Isian belum disimpan. Tutup saja?', 'Tutup').then((ya) => { if (ya) { dialog.berubah = false; dialog.kotak.hide(); } });
  });

  // Bootstrap mengabaikan hide() selama animasi buka, jadi tombol Kembali yang ditekan cepat dijalankan setelahnya.
  $('dialog').addEventListener('shown.bs.modal', () => {
    dialog.tampil = true;
    if (dialog.tutupNanti) { dialog.tutupNanti = false; dialog.kotak.hide(); }
  });

  $('dialog').addEventListener('hidden.bs.modal', () => {
    dialog.terbuka = false;
    dialog.tampil = false;
    dialog.tutupNanti = false;
    if (history.state && history.state.dialog) { abaikanKembali = true; history.back(); }
  });

  let tawaranPasang = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    tawaranPasang = e;
    $('tombolPasang').hidden = false;
  });
  window.addEventListener('appinstalled', () => { $('tombolPasang').hidden = true; });
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => { /* aplikasi tetap jalan tanpa mode offline */ });

  // Data diperbarui saat aplikasi dibuka lagi dari latar belakang.
  let terakhirMuat = Date.now();
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') kirimCek();
    if (document.visibilityState !== 'visible' || !state.token || Date.now() - terakhirMuat < 5 * 60000) return;
    if ($('dialog').classList.contains('show') || state.alatMenunggu) return;
    terakhirMuat = Date.now();
    muat();
  });

  pasangTema(ingatan.baca('tema') || 'dark');
  history.replaceState({ halaman: 'beranda' }, '');
  $('isianPin').hidden = Boolean(state.token);
  if (state.token) {
    try {
      const simpanan = JSON.parse(ingatan.baca('data'));
      if (simpanan) terapkan(simpanan);
    } catch (e) { /* simpanan rusak, tunggu data dari server */ }
    muat();
  }
})();
