(() => {
  'use strict';

  const JENIS_PERAWATAN = ['Oli mesin', 'Filter oli', 'Oli gardan', 'Oli matic', 'Oli transmisi', 'Filter solar', 'Filter bensin',
    'Filter udara', 'Filter AC', 'Minyak rem', 'Kampas rem depan', 'Kampas rem belakang', 'Coolant', 'Van belt', 'Aki', 'Ban', 'Busi', 'Tune up EGR', 'Rantai & gir'];
  const BULAN = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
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
    grafik: null, alatMenunggu: 0
  };

  /* ---------- Pembantu ---------- */
  const aman = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const ribuan = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const rupiah = (n) => 'Rp' + ribuan(n);
  const angkaDari = (t) => { const s = String(t).replace(/\D/g, ''); return s === '' ? null : Number(s); };
  const tglTeks = (t) => { if (!t) return ''; const [y, m, d] = t.split('-').map(Number); return `${d} ${BULAN[m - 1]} ${y}`; };
  const isoLokal = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const hariIni = () => isoLokal(new Date());
  const jumlah = (daftar) => daftar.reduce((t, s) => t + (s.nominal || 0), 0);
  const cocok = (kata, ...isi) => kata.toLowerCase().split(/\s+/).every((k) => isi.join(' ').toLowerCase().includes(k));
  const kendaraanAktif = () => state.data.kendaraan.find((k) => k.id === state.kendaraanId) || state.data.kendaraan[0] || null;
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

  function terapkan(data) {
    state.data = data;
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
      if (!$('dialog').classList.contains('show')) terapkan(r.data); else state.data = r.data;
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
    const dialogTerbuka = $('dialog').classList.contains('show');
    if (!$('konfirmasi').hidden) {
      history.pushState({ halaman: state.halaman, dialog: dialogTerbuka }, '');
      $('konfirmasiBatal').click();
    } else if (dialogTerbuka) {
      if (dialog.berubah) history.pushState({ halaman: state.halaman, dialog: true }, '');
      dialog.kotak.hide();
    } else tampilkan((e.state && e.state.halaman) || 'beranda');
  });

  function gambar() {
    if (!state.data) {
      $(state.halaman).innerHTML = kepala('Memuat data') + `<div class="badan"><div class="daftar">${'<div class="kerangka"></div>'.repeat(4)}</div></div>`;
      return;
    }
    if (state.grafik) { state.grafik.destroy(); state.grafik = null; }
    ({ beranda, riwayat, jadwal, part, tools, pengaturan })[state.halaman]();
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
    <button type="button" class="item" data-aksi="ubahKunjungan" data-id="${aman(j.kunjunganId)}">
      <i class="bi ${j.status === 'aman' ? 'bi-check2' : 'bi-exclamation-lg'} ${j.status}"></i>
      <span class="item-teks"><b>${aman(j.nama)}</b><span>${sisaTeks(j)}</span><span>Ganti di ${targetTeks(j)}</span></span>
      <span class="lencana ${j.status}">${LABEL_STATUS[j.status]}</span>
    </button>`;

  function pilihKendaraan(k) {
    return `<div class="pilih-kendaraan"><i class="bi ${ikonKendaraan(k)}"></i>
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

    $('beranda').innerHTML = kepala(state.data.config.APP_NAME, tombol, `
      <div class="kartu-km"><div>
        ${pilihKendaraan(k)}
        <div class="km-besar angka">${k.kmTerakhir === null ? 'Belum ada' : ribuan(k.kmTerakhir)} <small>KM</small></div>
        <div class="ket">${umurKm === null ? 'Isi KM agar jadwal bisa dihitung' : umurKm <= 0 ? 'Diperbarui hari ini' : `Diperbarui ${ribuan(umurKm)} hari lalu`}</div>
      </div>
      <div class="aksi-cepat">
        <button type="button" data-aksi="km"><i class="bi bi-speedometer2"></i>Isi KM</button>
        <button type="button" data-aksi="buka" data-ke="jadwal"><i class="bi bi-calendar-check"></i>Jadwal</button>
        <button type="button" data-aksi="riwayatKendaraan"><i class="bi bi-receipt"></i>Riwayat</button>
        <button type="button" data-aksi="kendaraan"><i class="bi bi-plus-lg"></i>Kendaraan</button>
      </div></div>`) + `
      <div class="badan dua-kolom">
        <div>
          <div class="bagian-kepala"><h2>${mendesak.length ? 'Perlu perhatian' : 'Jadwal berikutnya'}</h2><button type="button" class="tautan" data-aksi="buka" data-ke="jadwal">Lihat semua</button></div>
          <div class="daftar">${tampil.map(itemJadwal).join('') || kosong('bi-calendar-check', 'Belum ada jadwal. Isi "Ganti lagi di KM" saat mencatat service.', 'catat', 'Catat service')}</div>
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
        return `<article class="kunjungan">
          <div class="kunjungan-kepala"><div><b>${tglTeks(s.tanggal)}</b><span class="redup">${aman((kendaraan[s.kendaraanId] || {}).nama || 'Kendaraan dihapus')}${s.km !== null ? ' · KM ' + ribuan(s.km) : ''}${s.bengkel ? ' · ' + aman(s.bengkel) : ''}</span></div><b class="angka">${rupiah(jumlah(items))}</b></div>
          <ul>${items.map((i) => `<li><div>${aman(i.rincian)}${i.kmBerikut || i.tglBerikut ? `<small class="ganti">Ganti di ${targetTeks(i)}</small>` : ''}${i.keterangan ? `<small>${aman(i.keterangan)}</small>` : ''}</div><span class="angka">${rupiah(i.nominal || 0)}</span></li>`).join('')}</ul>
          <div class="kunjungan-kaki">
            <button type="button" class="tautan" data-aksi="ubahKunjungan" data-id="${aman(s.kunjunganId)}">Ubah</button>
            ${s.notaId ? `<button type="button" class="tautan" data-aksi="lihatNota" data-id="${aman(s.notaId)}">Foto nota</button>` : ''}
          </div></article>`;
      }).join('')}</div>`;
  }

  /* ---------- Jadwal ---------- */
  function jadwal() {
    const k = kendaraanAktif();
    const daftar = k ? state.data.jadwal.filter((j) => j.kendaraanId === k.id) : [];
    $('jadwal').innerHTML = kepala('Jadwal penggantian', tombolIkon('km', 'bi-speedometer2', 'Isi KM'), k ? pilihKendaraan(k) : '') + `
      <div class="badan">${daftar.length ? `<div class="daftar">${daftar.map(itemJadwal).join('')}</div>` : kosong('bi-calendar-check', 'Belum ada jadwal untuk kendaraan ini. Isi "Ganti lagi di KM" saat mencatat service.', 'catat', 'Catat service')}</div>`;
  }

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
        <div><div class="bagian-kepala"><h2>Keamanan</h2></div><div class="daftar">
          <button type="button" class="item" data-aksi="gantiPin"><i class="bi bi-key"></i><span class="item-teks"><b>Ganti PIN</b><span>Perangkat lain harus masuk ulang</span></span></button>
          <button type="button" class="item" data-aksi="keluar"><i class="bi bi-box-arrow-left"></i><span class="item-teks"><b>Keluar dari perangkat ini</b><span>PIN diminta lagi saat dibuka</span></span></button>
        </div></div>
      </div>`;
  }

  /* ---------- Dialog dan form ---------- */
  const isian = (nama, label, nilai = '', atribut = '') => `<div class="isian"><label for="f_${nama}">${label}</label><input id="f_${nama}" name="${nama}" value="${aman(nilai)}" ${atribut}></div>`;
  const dialog = { kotak: null, simpan: null, berubah: false };

  function bukaDialog({ judul, isi, kaki, simpan }) {
    $('dialogJudul').textContent = judul;
    $('dialogIsi').innerHTML = isi;
    $('dialogKaki').innerHTML = kaki;
    $('dialogKaki').hidden = !kaki;
    dialog.simpan = simpan || null;
    dialog.berubah = false;
    if (!(history.state && history.state.dialog)) history.pushState({ halaman: state.halaman, dialog: true }, '');
    dialog.kotak.show();
  }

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

  function formService(kunjunganId) {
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
        <div id="daftarRincian">${(lama.length ? lama : [{}]).map(barisRincian).join('')}</div>
        <button type="button" class="btn-kedua" style="width:100%;margin-bottom:18px" data-aksi="tambahRincian"><i class="bi bi-plus-lg"></i>Tambah rincian</button>
        <div class="isian"><span class="label">Foto nota</span><div id="wadahNota"></div><input type="file" id="fileNota" accept="image/*" hidden></div>`,
      kaki: `<div class="total"><span>Total</span><b class="angka" id="totalService"></b></div>${kakiForm(lama.length ? 'hapusKunjungan' : '')}`,
      simpan: simpanService
    });
    segarkanRincian();
    gambarNota();
  }

  function segarkanRincian() {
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

  async function simpanService() {
    const wadah = $('dialogIsi');
    bersihkanGalat(wadah);
    const tanggal = $('f_tanggal').value;
    const km = angkaDari($('f_km').value);
    if (!tanggal) galat($('f_tanggal'), 'Isi tanggal service.');
    const items = [...document.querySelectorAll('#daftarRincian .rincian')].map((b) => {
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
    });
    if (!lolos(wadah)) return;
    const kendaraanId = $('f_kendaraanId').value;
    const berhasil = await kirim('Menyimpan catatan', 'simpanKunjungan', {
      kunjunganId: form.kunjunganId, idBaru: form.idBaru, kendaraanId, tanggal, km, bengkel: $('f_bengkel').value.trim(), nota: form.nota, hapusNota: form.hapusNota, items
    });
    if (berhasil && kendaraanId !== state.kendaraanId) gantiKendaraan(kendaraanId);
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
      isi: isianPin('pinLama', 'PIN sekarang', 'current-password') + isianPin('pinBaru', 'PIN baru (6 sampai 12 angka)', 'new-password') + isianPin('pinUlang', 'Ulangi PIN baru', 'new-password'),
      kaki: kakiForm(),
      simpan: async () => {
        bersihkanGalat($('dialogIsi'));
        if (!$('f_pinLama').value) galat($('f_pinLama'), 'Isi PIN sekarang.');
        if (!/^\d{6,12}$/.test($('f_pinBaru').value)) galat($('f_pinBaru'), 'Isi 6 sampai 12 angka.');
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
    if (!/^\d{6,12}$/.test(pin)) { info.textContent = 'Isi PIN Anda, minimal 6 angka.'; $('pin').focus(); return; }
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
    ubahKunjungan(el) { formService(el.dataset.id); },
    km() { formKm(); },
    riwayatKendaraan() { state.riwayat = { cari: '', kendaraan: kendaraanAktif().id, tahun: '', tipe: '' }; navigateTo('riwayat'); },
    kendaraan(el) { formKendaraan(el.dataset.id); },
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
    if (el.closest('#dialogIsi')) dialog.berubah = true;
    if (el.classList.contains('salah')) bersihkanGalat(el.closest('.isian'));
    if (el.dataset.f === 'nominal') segarkanRincian();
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

  $('dialog').addEventListener('hidden.bs.modal', () => {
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
