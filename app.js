/*
 * PNJ Costing — antarmuka.
 * Perhitungan ada di hitung.js (PNJHitung); file ini hanya mengurus form,
 * tampilan hasil, riwayat, ekspor Excel dan cetak/PDF.
 */
(function () {
  'use strict';

  var H = window.PNJHitung;
  var KUNCI_RIWAYAT = 'pnj-costing:riwayat:v1';
  var KUNCI_DRAF = 'pnj-costing:draf:v1';
  var MAKS_RIWAYAT = 30;

  // Cadangan jika tarif.json tidak bisa dimuat (mis. dibuka langsung dari file).
  var TARIF_CADANGAN = {
    berlaku_mulai: '2026-12-04',
    metode: {
      kapal_cepat: { label: 'Kapal Cepat', tarif_per_m3: 1300000, biaya_dokumen: 700000 },
      loose_cargo: { label: 'Loose Cargo', tarif_per_m3: 620000, biaya_dokumen: 600000 }
    },
    asuransi: { persen: 0.0015, batas_invoice: 100000000, biaya_flat_di_bawah_batas: 100000, mode: 'flat_di_bawah_batas' },
    riwayat: []
  };

  var CONTOH = { nama: 'DaVinci Vanilla', ctn: '50', isi: '12', panjang: '29', lebar: '23', tinggi: '30', modal: '1.054.000' };

  var FIELD_PRODUK = [
    { k: 'nama', label: 'Nama produk', tipe: 'teks', kelas: 'full', ph: 'mis. DaVinci Vanilla' },
    { k: 'ctn', label: 'Jumlah CTN dibeli', satuan: 'CTN', mode: 'numeric', ph: '50' },
    { k: 'bonus', label: 'CTN bonus <small>(gratis)</small>', satuan: 'CTN', mode: 'numeric', ph: '0' },
    { k: 'isi', label: 'Isi per CTN', satuan: 'PCS', mode: 'numeric', ph: '12' },
    { k: 'modal', label: 'Modal per CTN', rp: true, mode: 'decimal', ph: '1.054.000' },
    { k: 'panjang', label: 'Panjang', satuan: 'cm', mode: 'decimal', ph: '29' },
    { k: 'lebar', label: 'Lebar', satuan: 'cm', mode: 'decimal', ph: '23' },
    { k: 'tinggi', label: 'Tinggi', satuan: 'cm', mode: 'decimal', ph: '30' },
    { k: 'refCtn', label: 'Jumlah CTN', satuan: 'CTN', mode: 'numeric', ph: '315' },
    { k: 'refM3', label: 'Kubikasi', satuan: 'm³', mode: 'decimal', ph: '2,95' }
  ];

  var state = {
    tarif: null,
    mode: 'detail',
    hasil: null,
    inputTerakhir: null,
    sudahHitung: false,
    idProduk: 0
  };

  var $ = function (id) { return document.getElementById(id); };

  /* ---------------- util ---------------- */

  function esc(s) {
    return String(s === null || s === undefined ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  var timerToast = null;
  function toast(pesan) {
    var el = $('toast');
    el.textContent = pesan;
    el.hidden = false;
    clearTimeout(timerToast);
    timerToast = setTimeout(function () { el.hidden = true; }, 2600);
  }

  function simpanLokal(kunci, nilai) {
    try { localStorage.setItem(kunci, JSON.stringify(nilai)); return true; } catch (e) { return false; }
  }
  function bacaLokal(kunci, cadangan) {
    try {
      var s = localStorage.getItem(kunci);
      return s ? JSON.parse(s) : cadangan;
    } catch (e) { return cadangan; }
  }

  function tanggalPanjang(d) {
    try {
      return d.toLocaleString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch (e) { return d.toISOString(); }
  }

  function tanggalIso(s) {
    if (!s) return '';
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return s;
    var bulan = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
    return Number(m[3]) + ' ' + bulan[Number(m[2]) - 1] + ' ' + m[1];
  }

  /* ---------------- tarif ---------------- */

  function muatTarif() {
    return fetch('tarif.json', { cache: 'no-cache' })
      .then(function (r) {
        if (!r.ok) throw new Error('HTTP ' + r.status);
        return r.json();
      })
      .then(function (cfg) { return { cfg: cfg, cadangan: false }; })
      .catch(function (e) {
        console.warn('[PNJ Costing] tarif.json gagal dimuat, memakai tarif cadangan:', e);
        return { cfg: TARIF_CADANGAN, cadangan: true };
      })
      .then(function (r) {
        try {
          state.tarif = H.siapkanTarif(r.cfg);
        } catch (e) {
          console.error('[PNJ Costing] tarif.json tidak valid:', e);
          state.tarif = H.siapkanTarif(TARIF_CADANGAN);
          r.cadangan = true;
          r.alasan = e.message;
        }
        if (r.cadangan) {
          var b = $('banner-tarif');
          b.hidden = false;
          b.textContent = 'File tarif tidak bisa dibaca' + (r.alasan ? ' (' + r.alasan + ')' : '') +
            '. Sementara memakai tarif bawaan per ' + tanggalIso(TARIF_CADANGAN.berlaku_mulai) + '.';
        }
        tampilkanTarif();
      });
  }

  function tampilkanTarif() {
    var t = state.tarif;
    var standarPersen = H.formatAngka(t.asuransi.persen.times(100), 4).replace(/,?0+$/, '');
    $('as-persen').placeholder = standarPersen;
    $('as-flat').placeholder = H.formatInput(t.asuransi.flat);
    $('lbl-as-flat').textContent = t.asuransi.mode === 'minimum'
      ? 'Asuransi minimal'
      : 'Jika invoice < ' + H.formatRp(t.asuransi.batas).replace(/\.000\.000$/, ' jt');
    $('as-hint').textContent = 'Kosongkan untuk memakai tarif standar (' + standarPersen + '%, ' + H.formatRp(t.asuransi.flat) + ').';
    $('tarif-berlaku').textContent = t.berlakuMulai ? 'berlaku ' + tanggalIso(t.berlakuMulai) : '';
    var baris = t.metode.map(function (m) {
      return '<tr><td>' + esc(m.label) + '</td><td>' + H.formatRp(m.tarifPerM3) + ' / m³</td><td>' + H.formatRp(m.biayaDokumen) + '</td></tr>';
    }).join('');
    var riwayat = t.riwayat.length
      ? '<h3 class="sub-judul">Riwayat perubahan</h3><ul class="catatan" style="padding-left:18px">' +
        t.riwayat.map(function (r) {
          return '<li><b>' + esc(tanggalIso(r.berlaku_mulai)) + '</b>: ' + esc(r.keterangan || '') + '</li>';
        }).join('') + '</ul>'
      : '';
    $('tarif-isi').innerHTML =
      '<div class="tbl-wrap"><table><thead><tr><th>Metode</th><th>Ongkos</th><th>Dokumen (BL, BC, Manifest)</th></tr></thead><tbody>' +
      baris + '</tbody></table></div>' +
      '<p class="catatan">' + esc(H.keteranganAsuransi(t.asuransi)) + '</p>' +
      '<p class="catatan">Tarif diubah lewat file <code>tarif.json</code> di repositori (tambahkan juga catatan di bagian riwayat).</p>' +
      riwayat;
  }

  /* ---------------- form produk ---------------- */

  function htmlField(f, id, nilai) {
    var attr = 'type="text" id="' + id + '" data-f="' + f.k + '" value="' + esc(nilai || '') + '" placeholder="' + esc(f.ph || '') + '"';
    var input;
    if (f.tipe === 'teks') {
      input = '<input ' + attr + '>';
    } else if (f.rp) {
      input = '<div class="unit pre"><i>Rp</i><input class="num" inputmode="' + f.mode + '" ' + attr + '></div>';
    } else {
      input = '<div class="unit"><input class="num" inputmode="' + f.mode + '" ' + attr + '><i>' + f.satuan + '</i></div>';
    }
    return '<div class="field ' + (f.kelas || '') + '"><label class="lbl" for="' + id + '">' + f.label + '</label>' + input +
      '<span class="ferr" data-err="' + f.k + '" hidden></span></div>';
  }

  function tambahProduk(data, fokus) {
    data = data || {};
    var no = ++state.idProduk;
    var el = document.createElement('div');
    el.className = 'produk';
    el.dataset.id = String(no);
    var f = function (k) { return FIELD_PRODUK.filter(function (x) { return x.k === k; })[0]; };
    var p = 'p' + no + '-';
    var sumber = data.sumberKubik === 'referensi' ? 'referensi' : 'dimensi';
    var grup = 'sumber-' + no;
    el.innerHTML =
      '<div class="produk-head"><b class="produk-judul">Produk</b>' +
      '<button type="button" class="btn danger small btn-hapus" aria-label="Hapus produk">Hapus</button></div>' +
      '<div class="grid2">' +
      htmlField(f('nama'), p + 'nama', data.nama) +
      htmlField(f('ctn'), p + 'ctn', data.ctn) +
      htmlField(f('bonus'), p + 'bonus', data.bonus) +
      htmlField(f('isi'), p + 'isi', data.isi) +
      htmlField(f('modal'), p + 'modal', data.modal) +
      '<div class="field full"><span class="lbl">Kubikasi dihitung dari</span><div class="radio-row" style="margin-top:0">' +
      '<label><input type="radio" name="' + grup + '" data-sumber value="dimensi"' + (sumber === 'dimensi' ? ' checked' : '') + '> Ukuran karton</label>' +
      '<label><input type="radio" name="' + grup + '" data-sumber value="referensi"' + (sumber === 'referensi' ? ' checked' : '') + '> Data invoice sebelumnya</label>' +
      '</div></div>' +
      '<div class="field full" data-grup="dimensi"><span class="lbl">Ukuran karton (P × L × T)</span><div class="grid3">' +
      ['panjang', 'lebar', 'tinggi'].map(function (k) { return htmlField(f(k), p + k, data[k]); }).join('') +
      '</div></div>' +
      '<div class="field full" data-grup="referensi"><span class="lbl">Dari invoice sebelumnya: … CTN = … m³</span><div class="grid2">' +
      ['refCtn', 'refM3'].map(function (k) { return htmlField(f(k), p + k, data[k]); }).join('') +
      '</div></div>' +
      '</div><p class="hint">CTN bonus: barang gratis (mis. promo beli 20 gratis 1). Ikut dikirim dan dihitung kubikasinya, tapi tidak ikut nilai invoice.</p>' +
      '<div class="kubik-info" aria-live="polite"></div>';
    $('daftar-produk').appendChild(el);
    aturSumber(el);
    Array.prototype.forEach.call(el.querySelectorAll('[data-sumber]'), function (r) {
      r.addEventListener('change', function () { aturSumber(el); perbaruiInfoKubik(el); });
    });
    el.querySelector('.btn-hapus').addEventListener('click', function () {
      el.remove();
      perbaruiJudulProduk();
      saatInputBerubah();
    });
    perbaruiJudulProduk();
    perbaruiInfoKubik(el);
    if (fokus) el.querySelector('input').focus();
    return el;
  }

  function semuaProdukEl() {
    return Array.prototype.slice.call($('daftar-produk').querySelectorAll('.produk'));
  }

  function perbaruiJudulProduk() {
    var daftar = semuaProdukEl();
    daftar.forEach(function (el, i) {
      el.querySelector('.produk-judul').textContent = daftar.length > 1 ? 'Produk ' + (i + 1) : 'Produk';
      el.querySelector('.btn-hapus').hidden = daftar.length < 2;
    });
    $('opsi-alokasi').hidden = daftar.length < 2;
  }

  function sumberProduk(el) {
    var r = el.querySelector('[data-sumber]:checked');
    return r && r.value === 'referensi' ? 'referensi' : 'dimensi';
  }

  function aturSumber(el) {
    var s = sumberProduk(el);
    Array.prototype.forEach.call(el.querySelectorAll('[data-grup]'), function (g) {
      g.hidden = g.dataset.grup !== s;
    });
  }

  function perbaruiInfoKubik(el) {
    var ambil = function (k) {
      var r = H.parseAngka(el.querySelector('[data-f="' + k + '"]').value);
      return r.status === 'ok' && r.nilai.gt(0) ? r.nilai : null;
    };
    var info = el.querySelector('.kubik-info');
    var perCtn = null;
    if (sumberProduk(el) === 'referensi') {
      var rc = ambil('refCtn'), rm = ambil('refM3');
      if (rc && rm) perCtn = rm.div(rc);
    } else {
      var p = ambil('panjang'), l = ambil('lebar'), t = ambil('tinggi');
      if (p && l && t) perCtn = p.times(l).times(t).div(1000000);
    }
    if (!perCtn) { info.textContent = ''; return; }
    var c = ambil('ctn');
    var bonusR = H.parseAngka(el.querySelector('[data-f="bonus"]').value);
    var bonus = bonusR.status === 'ok' && bonusR.nilai.gte(0) ? bonusR.nilai : null;
    var teks = 'Kubikasi per CTN: <b class="num">' + H.formatM3(perCtn) + '</b>';
    if (c) {
      var total = bonus ? c.plus(bonus) : c;
      teks += ' · total ' + H.formatAngka(total, 0) + ' CTN <b class="num">' + H.formatM3(perCtn.times(total)) + '</b>';
    }
    info.innerHTML = teks;
  }

  function dataProduk(el) {
    var d = { sumberKubik: sumberProduk(el) };
    FIELD_PRODUK.forEach(function (f) { d[f.k] = el.querySelector('[data-f="' + f.k + '"]').value; });
    return d;
  }

  function dataKubikasi() {
    var d = {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (inp) { d[inp.dataset.k] = inp.value; });
    return d;
  }

  function kumpulkanInput() {
    var alokasi = document.querySelector('input[name="alokasi"]:checked');
    return {
      mode: state.mode,
      produk: semuaProdukEl().map(dataProduk),
      kubikasi: dataKubikasi(),
      alokasi: alokasi ? alokasi.value : 'kubikasi',
      asuransi: { persen: $('as-persen').value, flat: $('as-flat').value },
      pembulatan: {
        aktif: $('bulat-aktif').checked,
        kelipatan: $('bulat-kelipatan').value,
        minimal: $('bulat-minimal').value
      }
    };
  }

  function isiForm(input) {
    $('daftar-produk').innerHTML = '';
    var daftar = input.produk && input.produk.length ? input.produk : [{}];
    daftar.forEach(function (p) { tambahProduk(p, false); });
    var k = input.kubikasi || {};
    Array.prototype.forEach.call(document.querySelectorAll('[data-k]'), function (inp) { inp.value = k[inp.dataset.k] || ''; });
    var r = document.querySelector('input[name="alokasi"][value="' + (input.alokasi === 'invoice' ? 'invoice' : 'kubikasi') + '"]');
    if (r) r.checked = true;
    var as = input.asuransi || {};
    $('as-persen').value = as.persen || '';
    $('as-flat').value = as.flat || '';
    var b = input.pembulatan || {};
    $('bulat-aktif').checked = !!b.aktif;
    $('bulat-kelipatan').value = b.kelipatan || '';
    $('bulat-minimal').value = b.minimal || '';
    $('bulat-isi').hidden = !b.aktif;
    gantiMode(input.mode === 'kubikasi' ? 'kubikasi' : 'detail', false);
  }

  function gantiMode(mode, hitungUlang) {
    state.mode = mode;
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.setAttribute('aria-selected', String(t.dataset.mode === mode));
    });
    $('panel-detail').hidden = mode !== 'detail';
    $('panel-kubikasi').hidden = mode !== 'kubikasi';
    if (hitungUlang !== false) saatInputBerubah();
  }

  /* ---------------- galat ---------------- */

  function bersihkanGalat() {
    Array.prototype.forEach.call(document.querySelectorAll('[aria-invalid="true"]'), function (el) { el.removeAttribute('aria-invalid'); });
    Array.prototype.forEach.call(document.querySelectorAll('.ferr'), function (el) { el.hidden = true; el.textContent = ''; });
    $('galat-box').hidden = true;
  }

  function tandaiField(inp, pesan) {
    if (!inp) return;
    inp.setAttribute('aria-invalid', 'true');
    var wadah = inp.closest('.field');
    var err = wadah && wadah.querySelector('.ferr');
    if (err) { err.textContent = pesan.replace(/^Produk \d+: /, ''); err.hidden = false; }
  }

  function tampilkanGalat(galat, fokus) {
    bersihkanGalat();
    var produkEl = semuaProdukEl();
    var pertama = null;
    galat.forEach(function (g) {
      var inp = null;
      if (g.field && (g.field.indexOf('bulat-') === 0 || g.field.indexOf('as-') === 0)) {
        inp = $(g.field);
      } else if (state.mode === 'kubikasi') {
        inp = document.querySelector('[data-k="' + g.field + '"]');
      } else if (typeof g.produk === 'number' && produkEl[g.produk]) {
        inp = produkEl[g.produk].querySelector('[data-f="' + g.field + '"]');
      }
      tandaiField(inp, g.pesan);
      if (!pertama && inp) pertama = inp;
    });
    var box = $('galat-box');
    box.innerHTML = '<b>Data belum lengkap atau belum benar:</b><ul>' +
      galat.map(function (g) { return '<li>' + esc(g.pesan) + '</li>'; }).join('') + '</ul>';
    box.hidden = false;
    if (fokus && pertama) pertama.focus();
  }

  /* ---------------- hitung ---------------- */

  function jalankan(paksa) {
    if (!state.tarif) return;
    var input = kumpulkanInput();
    var r;
    try {
      r = H.hitung(input, state.tarif);
    } catch (e) {
      console.error('[PNJ Costing] gagal menghitung:', e);
      toast('Terjadi kesalahan saat menghitung: ' + e.message);
      return;
    }
    simpanLokal(KUNCI_DRAF, input);
    if (r.galat.length) {
      if (paksa || state.sudahHitung) tampilkanGalat(r.galat, paksa);
      if (paksa) {
        state.hasil = null;
        renderKosong('Lengkapi data di sebelah kiri untuk melihat hasil.');
      }
      return;
    }
    bersihkanGalat();
    state.sudahHitung = true;
    state.hasil = r.hasil;
    state.inputTerakhir = input;
    renderHasil(r.hasil);
    if (paksa && window.matchMedia('(max-width:900px)').matches) {
      $('kartu-hasil').scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  var timerInput = null;
  function saatInputBerubah() {
    clearTimeout(timerInput);
    timerInput = setTimeout(function () { jalankan(false); }, 250);
  }

  /* ---------------- render hasil ---------------- */

  function renderKosong(pesan) {
    $('aksi-hasil').hidden = true;
    $('hasil').innerHTML = '<div class="kosong"><b>Belum ada hasil</b>' + esc(pesan) + '</div>';
  }

  function barisTabel(label, sel, kelas) {
    return '<tr' + (kelas ? ' class="' + kelas + '"' : '') + '><td>' + label + '</td>' + sel.join('') + '</tr>';
  }

  function selMetode(h, ambil, fmt) {
    var murah = h.perbandingan.sama ? null : h.perbandingan.termurah;
    return h.metode.map(function (m) {
      var v = ambil(m);
      return '<td' + (m.kunci === murah ? ' class="murah"' : '') + '>' + fmt(v) + '</td>';
    });
  }

  function sama(nilai, fmt, jumlah) {
    var s = [];
    for (var i = 0; i < jumlah; i++) s.push('<td>' + fmt(nilai) + '</td>');
    return s;
  }

  function kepalaTabel(h) {
    var murah = h.perbandingan.sama ? null : h.perbandingan.termurah;
    return '<thead><tr><th>Keterangan</th>' + h.metode.map(function (m) {
      return '<th>' + esc(m.label) + (m.kunci === murah ? '<span class="tag">Hemat</span>' : '') + '</th>';
    }).join('') + '</tr></thead>';
  }

  function ringkasanVerdict(h) {
    var pb = h.perbandingan;
    var dasar = h.mode === 'kubikasi' && h.dasarPerbandingan === 'subtotal' ? ' (ongkos + dokumen)' : '';
    if (pb.sama) {
      return '<div class="verdict"><div class="stat win" style="grid-column:1/-1"><small>Kesimpulan</small><b>Biaya kedua metode sama</b></div></div>';
    }
    return '<div class="verdict">' +
      '<div class="stat win"><small>Paling ekonomis</small><b>' + esc(pb.termurahLabel) + '</b></div>' +
      '<div class="stat"><small>Selisih biaya' + dasar + '</small><b>' + H.formatRp(pb.selisih) + '</b></div>' +
      '<div class="stat"><small>Penghematan</small><b>' + H.formatPersen(pb.persenHemat) + '</b></div>' +
      '</div>';
  }

  function teksKesimpulan(h) {
    var pb = h.perbandingan;
    if (pb.sama) return 'Biaya pengiriman kedua metode sama.';
    var dasar = h.mode === 'kubikasi' && h.dasarPerbandingan === 'subtotal' ? 'ongkos + biaya dokumen' : 'total biaya pengiriman';
    return pb.termurahLabel + ' paling ekonomis: ' + dasar + ' lebih murah ' + H.formatRp(pb.selisih) +
      ' (' + H.formatPersen(pb.persenHemat) + ') dibanding ' + pb.termahalLabel + '.';
  }

  function catatanHasil(h) {
    var c = [];
    c.push(h.keteranganAsuransi);
    if (h.pembulatan.aktif) {
      var aturan = [];
      if (h.pembulatan.kelipatan) aturan.push('ke atas per ' + H.formatAngka(h.pembulatan.kelipatan, 4).replace(/,?0+$/, '') + ' m³');
      if (h.pembulatan.minimal) aturan.push('minimal ' + H.formatAngka(h.pembulatan.minimal, 4).replace(/,?0+$/, '') + ' m³');
      c.push('Kubikasi dibulatkan ' + aturan.join(', ') + ': aktual ' + H.formatM3(h.kubikAktual) +
        ', ditagih ' + H.formatM3(h.kubikDitagih) + '.');
    }
    if (h.mode === 'detail' && h.banyakProduk) {
      c.push('Ongkos per m³ dibagi ke tiap produk menurut kubikasi; biaya dokumen dan asuransi dibagi menurut ' +
        (h.alokasi.dasar === 'invoice' ? 'nilai invoice' : 'kubikasi') + '.');
      if (h.alokasi.catatan) c.push(h.alokasi.catatan);
    }
    if (h.mode === 'kubikasi' && h.sumberInvoice === 'modal_x_ctn') {
      c.push('Nilai invoice dihitung dari modal per CTN × jumlah CTN.');
    }
    c.push('Tarif berlaku ' + tanggalIso(state.tarif.berlakuMulai) + '. Angka dibulatkan hanya saat ditampilkan.');
    return '<ul class="catatan">' + c.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>';
  }

  function adaBonus(x) { return !!(x && x.bonus !== undefined ? x.bonus && !x.bonus.isZero() : x.totalBonus && !x.totalBonus.isZero()); }

  function teksSumberKubik(p) {
    if (p.sumberKubik === 'referensi') return 'invoice ' + H.formatAngka(p.refCtn, 0) + ' CTN = ' + H.formatInput(p.refM3) + ' m³';
    return H.formatInput(p.panjang) + ' × ' + H.formatInput(p.lebar) + ' × ' + H.formatInput(p.tinggi) + ' cm';
  }

  function barisModal(x, rp, n, b) {
    if (adaBonus(x)) {
      b.push(barisTabel('Harga beli per CTN', sama(x.hargaBeliCtn, rp, n)));
      b.push(barisTabel('Modal efektif per CTN <small class="muted">(termasuk bonus)</small>', sama(x.modalCtn, rp, n)));
      b.push(barisTabel('Modal efektif per PCS', sama(x.modalPcs, rp, n)));
    } else {
      b.push(barisTabel('Modal awal per CTN', sama(x.modalCtn, rp, n)));
      b.push(barisTabel('Modal awal per PCS', sama(x.modalPcs, rp, n)));
    }
  }

  function renderDetail(h) {
    var n = h.metode.length;
    var rp = H.formatRp, pct = H.formatPersen, m3 = H.formatM3, ang = function (x) { return H.formatAngka(x, 0); };
    var b = [];
    b.push(barisTabel('Total jumlah CTN', sama(h.totalCtn, ang, n)));
    if (adaBonus(h)) b.push(barisTabel('di antaranya CTN bonus', sama(h.totalBonus, ang, n)));
    b.push(barisTabel('Total jumlah PCS', sama(h.totalPcs, ang, n)));
    b.push(barisTabel(h.dibulatkan ? 'Total kubikasi (aktual)' : 'Total kubikasi', sama(h.kubikAktual, m3, n)));
    if (h.dibulatkan) b.push(barisTabel('Kubikasi ditagih', sama(h.kubikDitagih, m3, n)));
    b.push(barisTabel('Total nilai invoice', sama(h.totalInvoice, rp, n)));
    b.push(barisTabel('Ongkos pengiriman', selMetode(h, function (m) { return m.ongkos; }, rp)));
    b.push(barisTabel('Biaya dokumen', selMetode(h, function (m) { return m.dokumen; }, rp)));
    b.push(barisTabel('Biaya asuransi', selMetode(h, function (m) { return m.asuransi; }, rp)));
    b.push(barisTabel('Total biaya pengiriman', selMetode(h, function (m) { return m.total; }, rp), 'tebal'));

    if (!h.banyakProduk) {
      var p = h.produk[0];
      barisModal(p, rp, n, b);
      b.push(barisTabel('Tambahan biaya per CTN', selMetode(h, function (m) { return m.produk[0].tambahanCtn; }, rp)));
      b.push(barisTabel('Tambahan biaya per PCS', selMetode(h, function (m) { return m.produk[0].tambahanPcs; }, rp)));
      b.push(barisTabel('HPP akhir per CTN', selMetode(h, function (m) { return m.produk[0].hppCtn; }, rp), 'tebal'));
      b.push(barisTabel('HPP akhir per PCS', selMetode(h, function (m) { return m.produk[0].hppPcs; }, rp), 'tebal'));
    }
    b.push(barisTabel('Persentase kenaikan modal', selMetode(h, function (m) { return m.kenaikan; }, pct)));

    var html = ringkasanVerdict(h) +
      (h.banyakProduk ? '' : '<p class="hint" style="margin:0 0 8px">' + esc(h.produk[0].nama) + '</p>') +
      '<div class="tbl-wrap"><table>' + kepalaTabel(h) + '<tbody>' + b.join('') + '</tbody></table></div>';

    if (h.banyakProduk) {
      var bp = [];
      h.produk.forEach(function (p, i) {
        bp.push('<tr class="sub"><td colspan="' + (n + 1) + '">' + esc(p.nama) + ' · ' + ang(p.ctn) + ' CTN' + (adaBonus(p) ? ' (bonus ' + ang(p.bonus) + ')' : '') + ' × ' + ang(p.isi) +
          ' PCS · ' + m3(p.kubik) + ' · ' + rp(p.invoice) + '</td></tr>');
        bp.push(barisTabel('Alokasi biaya pengiriman', selMetode(h, function (m) { return m.produk[i].biaya; }, rp)));
        barisModal(p, rp, n, bp);
        bp.push(barisTabel('Tambahan biaya per CTN', selMetode(h, function (m) { return m.produk[i].tambahanCtn; }, rp)));
        bp.push(barisTabel('Tambahan biaya per PCS', selMetode(h, function (m) { return m.produk[i].tambahanPcs; }, rp)));
        bp.push(barisTabel('HPP akhir per CTN', selMetode(h, function (m) { return m.produk[i].hppCtn; }, rp), 'tebal'));
        bp.push(barisTabel('HPP akhir per PCS', selMetode(h, function (m) { return m.produk[i].hppPcs; }, rp), 'tebal'));
        bp.push(barisTabel('Persentase kenaikan modal', selMetode(h, function (m) { return m.produk[i].kenaikan; }, pct)));
      });
      html += '<h3 class="sub-judul">HPP per produk</h3><div class="tbl-wrap"><table>' + kepalaTabel(h) +
        '<tbody>' + bp.join('') + '</tbody></table></div>';
    }
    html += '<p class="catatan" style="font-weight:600;color:var(--fg)">' + esc(teksKesimpulan(h)) + '</p>';
    return html + catatanHasil(h);
  }

  function renderKubikasi(h) {
    var n = h.metode.length;
    var rp = H.formatRp, pct = H.formatPersen, m3 = H.formatM3, ang = function (x) { return H.formatAngka(x, 0); };
    var b = [];
    if (h.totalCtn) b.push(barisTabel('Total jumlah CTN', sama(h.totalCtn, ang, n)));
    if (h.totalCtn && adaBonus(h)) b.push(barisTabel('di antaranya CTN bonus', sama(h.totalBonus, ang, n)));
    if (h.totalPcs) b.push(barisTabel('Total jumlah PCS', sama(h.totalPcs, ang, n)));
    b.push(barisTabel(h.dibulatkan ? 'Total kubikasi (aktual)' : 'Total kubikasi', sama(h.kubikAktual, m3, n)));
    if (h.dibulatkan) b.push(barisTabel('Kubikasi ditagih', sama(h.kubikDitagih, m3, n)));
    if (h.totalInvoice !== null) b.push(barisTabel('Total nilai invoice', sama(h.totalInvoice, rp, n)));
    b.push(barisTabel('Ongkos pengiriman', selMetode(h, function (m) { return m.ongkos; }, rp)));
    b.push(barisTabel('Biaya dokumen', selMetode(h, function (m) { return m.dokumen; }, rp)));
    if (h.lengkap.asuransi) {
      b.push(barisTabel('Biaya asuransi', selMetode(h, function (m) { return m.asuransi; }, rp)));
      b.push(barisTabel('Total biaya pengiriman', selMetode(h, function (m) { return m.total; }, rp), 'tebal'));
    } else {
      b.push(barisTabel('Subtotal (tanpa asuransi)', selMetode(h, function (m) { return m.subtotal; }, rp), 'tebal'));
    }
    if (h.lengkap.hpp) {
      barisModal({ totalBonus: h.totalBonus, hargaBeliCtn: h.hargaBeliCtn, modalCtn: h.modalCtn, modalPcs: h.modalPcs }, rp, n, b);
      b.push(barisTabel('Tambahan biaya per CTN', selMetode(h, function (m) { return m.tambahanCtn; }, rp)));
      b.push(barisTabel('Tambahan biaya per PCS', selMetode(h, function (m) { return m.tambahanPcs; }, rp)));
      b.push(barisTabel('HPP akhir per CTN', selMetode(h, function (m) { return m.hppCtn; }, rp), 'tebal'));
      b.push(barisTabel('HPP akhir per PCS', selMetode(h, function (m) { return m.hppPcs; }, rp), 'tebal'));
    }
    if (h.lengkap.asuransi && h.totalInvoice && !h.totalInvoice.isZero()) {
      b.push(barisTabel('Persentase kenaikan modal', selMetode(h, function (m) { return m.kenaikan; }, pct)));
    }
    var pesan = h.pesan.length
      ? '<div class="info-box"><ul>' + h.pesan.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div>'
      : '';
    return ringkasanVerdict(h) + pesan +
      (h.nama ? '<p class="hint" style="margin:0 0 8px">' + esc(h.nama) + '</p>' : '') +
      '<div class="tbl-wrap"><table>' + kepalaTabel(h) + '<tbody>' + b.join('') + '</tbody></table></div>' +
      '<p class="catatan" style="font-weight:600;color:var(--fg)">' + esc(teksKesimpulan(h)) + '</p>' +
      catatanHasil(h);
  }

  function renderHasil(h) {
    $('hasil').innerHTML = h.mode === 'kubikasi' ? renderKubikasi(h) : renderDetail(h);
    $('aksi-hasil').hidden = false;
    renderCetakInput(h);
  }

  function renderCetakInput(h) {
    $('print-tanggal').textContent = 'Dibuat ' + tanggalPanjang(new Date()) + ' · tarif berlaku ' + tanggalIso(state.tarif.berlakuMulai);
    var rp = H.formatRp, ang = function (x) { return H.formatAngka(x, 0); }, num = function (x) { return H.formatInput(x); };
    var html;
    if (h.mode === 'detail') {
      html = '<table><thead><tr><th>Produk</th><th>CTN dibeli</th><th>Bonus</th><th>Isi/CTN</th><th>Kubikasi dari</th><th>Modal/CTN</th></tr></thead><tbody>' +
        h.produk.map(function (p) {
          return '<tr><td>' + esc(p.nama) + '</td><td>' + ang(p.ctnBayar) + '</td><td>' + ang(p.bonus) + '</td><td>' + ang(p.isi) + '</td><td>' +
            esc(teksSumberKubik(p)) + '</td><td>' + rp(p.hargaBeliCtn) + '</td></tr>';
        }).join('') + '</tbody></table>';
    } else {
      html = '<p>Input total kubikasi: ' + H.formatM3(h.kubikAktual) +
        (h.totalInvoice !== null ? ' · invoice ' + rp(h.totalInvoice) : '') +
        (h.nama ? ' · ' + esc(h.nama) : '') + '</p>';
    }
    $('print-input').innerHTML = html;
  }

  /* ---------------- riwayat ---------------- */

  function judulSimulasi(h) {
    if (h.mode === 'kubikasi') return (h.nama ? h.nama + ' · ' : '') + 'Total ' + H.formatM3(h.kubikAktual);
    var nama = h.produk.map(function (p) { return p.nama; });
    return nama.length > 2 ? nama.slice(0, 2).join(', ') + ' +' + (nama.length - 2) + ' produk' : nama.join(', ');
  }

  function simpanRiwayat() {
    if (!state.hasil || !state.inputTerakhir) return;
    var h = state.hasil;
    var daftar = bacaLokal(KUNCI_RIWAYAT, []);
    if (!Array.isArray(daftar)) daftar = [];
    var pb = h.perbandingan;
    daftar.unshift({
      id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      waktu: new Date().toISOString(),
      judul: judulSimulasi(h),
      ringkas: pb.sama ? 'Biaya sama' : pb.termurahLabel + ' hemat ' + H.formatRp(pb.selisih),
      input: state.inputTerakhir
    });
    if (daftar.length > MAKS_RIWAYAT) daftar = daftar.slice(0, MAKS_RIWAYAT);
    if (simpanLokal(KUNCI_RIWAYAT, daftar)) {
      toast('Simulasi disimpan ke riwayat.');
    } else {
      toast('Gagal menyimpan: penyimpanan browser tidak tersedia.');
    }
    renderRiwayat();
  }

  function renderRiwayat() {
    var daftar = bacaLokal(KUNCI_RIWAYAT, []);
    if (!Array.isArray(daftar)) daftar = [];
    $('jumlah-riwayat').textContent = String(daftar.length);
    var ul = $('riwayat-list');
    if (!daftar.length) {
      ul.innerHTML = '<li class="muted" style="font-size:14px">Belum ada simulasi tersimpan. Tekan <b>Simpan</b> pada hasil.</li>';
      return;
    }
    ul.innerHTML = daftar.map(function (r) {
      return '<li><div class="r-info"><b>' + esc(r.judul) + '</b><span>' + esc(tanggalPanjang(new Date(r.waktu))) +
        ' · ' + esc(r.ringkas) + '</span></div>' +
        '<button type="button" class="btn ghost small" data-buka="' + esc(r.id) + '">Buka</button>' +
        '<button type="button" class="btn danger small" data-hapus="' + esc(r.id) + '" aria-label="Hapus simulasi">Hapus</button></li>';
    }).join('');
  }

  function aksiRiwayat(e) {
    var buka = e.target.closest('[data-buka]');
    var hapus = e.target.closest('[data-hapus]');
    var daftar = bacaLokal(KUNCI_RIWAYAT, []);
    if (!Array.isArray(daftar)) return;
    if (buka) {
      var r = daftar.filter(function (x) { return x.id === buka.dataset.buka; })[0];
      if (!r) return;
      isiForm(r.input);
      state.sudahHitung = true;
      jalankan(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      toast('Simulasi dibuka.');
    } else if (hapus) {
      simpanLokal(KUNCI_RIWAYAT, daftar.filter(function (x) { return x.id !== hapus.dataset.hapus; }));
      renderRiwayat();
    }
  }

  /* ---------------- ekspor Excel ---------------- */

  var muatExcelJS = null;
  function siapkanExcelJS() {
    if (window.ExcelJS) return Promise.resolve(window.ExcelJS);
    if (muatExcelJS) return muatExcelJS;
    muatExcelJS = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'vendor/exceljs.min.js';
      s.onload = function () { window.ExcelJS ? resolve(window.ExcelJS) : reject(new Error('ExcelJS tidak tersedia')); };
      s.onerror = function () { muatExcelJS = null; reject(new Error('Gagal memuat pustaka Excel')); };
      document.head.appendChild(s);
    });
    return muatExcelJS;
  }

  function nilaiExcel(x) { return x === null || x === undefined ? null : Number(x.toString()); }

  function eksporExcel() {
    var h = state.hasil;
    if (!h) return;
    var tombol = $('btn-excel');
    tombol.disabled = true;
    siapkanExcelJS().then(function (ExcelJS) {
      var wb = new ExcelJS.Workbook();
      wb.creator = 'PNJ Costing';
      wb.created = new Date();
      var ws = wb.addWorksheet('Perbandingan', { pageSetup: { paperSize: 9, orientation: 'portrait', fitToPage: true, fitToWidth: 1 } });
      var n = h.metode.length;
      ws.columns = [{ width: 34 }].concat(h.metode.map(function () { return { width: 20 }; }));
      var FMT = { rp: '"Rp"#,##0', m3: '0.0000" m³"', pct: '0.00%', int: '#,##0' };
      var biru = 'FF10638F';

      ws.addRow(['Perbandingan Ongkir & HPP – PNJ Costing']).font = { bold: true, size: 14, color: { argb: biru } };
      ws.addRow(['Dibuat ' + tanggalPanjang(new Date()) + ' · tarif berlaku ' + tanggalIso(state.tarif.berlakuMulai)]).font = { italic: true, color: { argb: 'FF56656F' } };
      ws.addRow([]);

      // Data input
      if (h.mode === 'detail') {
        var kepalaIn = ws.addRow(['Produk', 'CTN dibeli', 'CTN bonus', 'Kubikasi dari', 'Modal per CTN', 'Isi per CTN']);
        kepalaIn.font = { bold: true };
        if (ws.getColumn(4).width < 28) ws.getColumn(4).width = 28;
        if (ws.getColumn(5).width < 20) ws.getColumn(5).width = 20;
        h.produk.forEach(function (p) {
          var r = ws.addRow([p.nama, nilaiExcel(p.ctnBayar), nilaiExcel(p.bonus), teksSumberKubik(p), nilaiExcel(p.hargaBeliCtn), nilaiExcel(p.isi)]);
          r.getCell(2).numFmt = FMT.int;
          r.getCell(3).numFmt = FMT.int;
          r.getCell(5).numFmt = FMT.rp;
          r.getCell(6).numFmt = FMT.int;
        });
      } else {
        var rIn = ws.addRow(['Input total kubikasi', nilaiExcel(h.kubikAktual)]);
        rIn.getCell(2).numFmt = FMT.m3;
        if (h.nama) ws.addRow(['Nama produk', h.nama]);
      }
      ws.addRow([]);

      var kepala = ws.addRow(['Keterangan'].concat(h.metode.map(function (m) { return m.label; })));
      kepala.eachCell(function (c) {
        c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
        c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: biru } };
        c.alignment = { horizontal: 'center' };
      });

      function baris(label, ambil, fmt, tebal, persen) {
        var nilai = h.metode.map(function (m) {
          var v = ambil(m);
          if (v === null || v === undefined) return null;
          return persen ? nilaiExcel(v) / 100 : nilaiExcel(v);
        });
        var r = ws.addRow([label].concat(nilai));
        for (var i = 2; i <= n + 1; i++) r.getCell(i).numFmt = fmt;
        if (tebal) {
          r.font = { bold: true };
          r.eachCell(function (c) { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1F6F9' } }; });
        }
        return r;
      }
      var tetap = function (v) { return function () { return v; }; };

      if (h.totalCtn) baris('Total jumlah CTN', tetap(h.totalCtn), FMT.int);
      if (h.totalCtn && adaBonus(h)) baris('di antaranya CTN bonus', tetap(h.totalBonus), FMT.int);
      if (h.totalPcs) baris('Total jumlah PCS', tetap(h.totalPcs), FMT.int);
      baris(h.dibulatkan ? 'Total kubikasi (aktual)' : 'Total kubikasi', tetap(h.kubikAktual), FMT.m3);
      if (h.dibulatkan) baris('Kubikasi ditagih', tetap(h.kubikDitagih), FMT.m3);
      if (h.totalInvoice !== null) baris('Total nilai invoice', tetap(h.totalInvoice), FMT.rp);
      baris('Ongkos pengiriman', function (m) { return m.ongkos; }, FMT.rp);
      baris('Biaya dokumen', function (m) { return m.dokumen; }, FMT.rp);
      if (h.lengkap.asuransi) {
        baris('Biaya asuransi', function (m) { return m.asuransi; }, FMT.rp);
        baris('Total biaya pengiriman', function (m) { return m.total; }, FMT.rp, true);
      } else {
        baris('Subtotal (tanpa asuransi)', function (m) { return m.subtotal; }, FMT.rp, true);
      }

      if (h.mode === 'detail' && !h.banyakProduk) {
        var p0 = h.produk[0];
        if (adaBonus(p0)) baris('Harga beli per CTN', tetap(p0.hargaBeliCtn), FMT.rp);
        baris(adaBonus(p0) ? 'Modal efektif per CTN (termasuk bonus)' : 'Modal awal per CTN', tetap(p0.modalCtn), FMT.rp);
        baris(adaBonus(p0) ? 'Modal efektif per PCS' : 'Modal awal per PCS', tetap(p0.modalPcs), FMT.rp);
        baris('Tambahan biaya per CTN', function (m) { return m.produk[0].tambahanCtn; }, FMT.rp);
        baris('Tambahan biaya per PCS', function (m) { return m.produk[0].tambahanPcs; }, FMT.rp);
        baris('HPP akhir per CTN', function (m) { return m.produk[0].hppCtn; }, FMT.rp, true);
        baris('HPP akhir per PCS', function (m) { return m.produk[0].hppPcs; }, FMT.rp, true);
      } else if (h.mode === 'kubikasi' && h.lengkap.hpp) {
        if (adaBonus(h)) baris('Harga beli per CTN', tetap(h.hargaBeliCtn), FMT.rp);
        baris(adaBonus(h) ? 'Modal efektif per CTN (termasuk bonus)' : 'Modal awal per CTN', tetap(h.modalCtn), FMT.rp);
        baris(adaBonus(h) ? 'Modal efektif per PCS' : 'Modal awal per PCS', tetap(h.modalPcs), FMT.rp);
        baris('Tambahan biaya per CTN', function (m) { return m.tambahanCtn; }, FMT.rp);
        baris('Tambahan biaya per PCS', function (m) { return m.tambahanPcs; }, FMT.rp);
        baris('HPP akhir per CTN', function (m) { return m.hppCtn; }, FMT.rp, true);
        baris('HPP akhir per PCS', function (m) { return m.hppPcs; }, FMT.rp, true);
      }
      if (h.metode.some(function (m) { return m.kenaikan !== null && m.kenaikan !== undefined; })) {
        baris('Persentase kenaikan modal', function (m) { return m.kenaikan; }, FMT.pct, false, true);
      }

      ws.addRow([]);
      var pb = h.perbandingan;
      var rs = ws.addRow(['Selisih biaya pengiriman', nilaiExcel(pb.selisih)]);
      rs.getCell(2).numFmt = FMT.rp;
      var rh = ws.addRow(['Persentase penghematan', nilaiExcel(pb.persenHemat) / 100]);
      rh.getCell(2).numFmt = FMT.pct;
      ws.addRow(['Kesimpulan', teksKesimpulan(h)]).font = { bold: true };
      ws.addRow([]);
      h.pesan.forEach(function (p) { ws.addRow([p]).font = { color: { argb: 'FF87570A' } }; });
      ws.addRow([h.keteranganAsuransi]).font = { italic: true, color: { argb: 'FF56656F' } };

      if (h.mode === 'detail' && h.banyakProduk) {
        var wp = wb.addWorksheet('Per Produk');
        wp.columns = [{ width: 28 }, { width: 18 }, { width: 18 }].concat(
          h.metode.reduce(function (a) { return a.concat([{ width: 18 }, { width: 18 }, { width: 18 }, { width: 14 }]); }, []));
        var kp = ['Produk', 'Modal efektif per CTN', 'Modal efektif per PCS'];
        h.metode.forEach(function (m) {
          kp.push(m.label + ': alokasi biaya', m.label + ': HPP/CTN', m.label + ': HPP/PCS', m.label + ': kenaikan');
        });
        var rk = wp.addRow(kp);
        rk.eachCell(function (c) {
          c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
          c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: biru } };
          c.alignment = { wrapText: true, vertical: 'middle' };
        });
        h.produk.forEach(function (p, i) {
          var isi = [p.nama, nilaiExcel(p.modalCtn), nilaiExcel(p.modalPcs)];
          h.metode.forEach(function (m) {
            var x = m.produk[i];
            isi.push(nilaiExcel(x.biaya), nilaiExcel(x.hppCtn), nilaiExcel(x.hppPcs), x.kenaikan === null ? null : nilaiExcel(x.kenaikan) / 100);
          });
          var r = wp.addRow(isi);
          r.eachCell(function (c, col) {
            if (col === 1) return;
            var posisi = (col - 4) % 4;
            c.numFmt = col >= 4 && posisi === 3 ? FMT.pct : FMT.rp;
          });
        });
        wp.addRow([]);
        wp.addRow(['Biaya dokumen dan asuransi dialokasikan menurut ' + (h.alokasi.dasar === 'invoice' ? 'nilai invoice' : 'kubikasi') + '.']);
      }

      return wb.xlsx.writeBuffer();
    }).then(function (buf) {
      var blob = new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
      var a = document.createElement('a');
      var nama = judulSimulasi(state.hasil).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-').slice(0, 40) || 'simulasi';
      var tgl = new Date();
      var stamp = tgl.getFullYear() + String(tgl.getMonth() + 1).padStart(2, '0') + String(tgl.getDate()).padStart(2, '0');
      a.href = URL.createObjectURL(blob);
      a.download = 'PNJ-Costing-' + nama + '-' + stamp + '.xlsx';
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
      toast('File Excel diunduh.');
    }).catch(function (e) {
      console.error('[PNJ Costing] ekspor Excel gagal:', e);
      toast('Ekspor Excel gagal: ' + e.message);
    }).then(function () {
      tombol.disabled = false;
    });
  }

  /* ---------------- pasang event ---------------- */

  function pasang() {
    Array.prototype.forEach.call(document.querySelectorAll('.tab'), function (t) {
      t.addEventListener('click', function () { gantiMode(t.dataset.mode); });
      t.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          var lain = t.dataset.mode === 'detail' ? 'kubikasi' : 'detail';
          gantiMode(lain);
          $('tab-' + lain).focus();
        }
      });
    });

    var form = $('form');
    form.addEventListener('submit', function (e) {
      e.preventDefault();
      state.sudahHitung = true;
      jalankan(true);
    });
    form.addEventListener('input', function (e) {
      var prod = e.target.closest('.produk');
      if (prod) perbaruiInfoKubik(prod);
      if (e.target.id === 'bulat-aktif') $('bulat-isi').hidden = !e.target.checked;
      saatInputBerubah();
    });
    form.addEventListener('change', function (e) {
      if (e.target.id === 'bulat-aktif') $('bulat-isi').hidden = !e.target.checked;
      saatInputBerubah();
    });
    // Rapikan angka saat keluar dari field (mis. 1054000 -> 1.054.000).
    form.addEventListener('focusout', function (e) {
      var t = e.target;
      if (!t.classList || !t.classList.contains('num')) return;
      var p = H.parseAngka(t.value);
      if (p.status === 'ok') {
        var rapi = H.formatInput(p.nilai);
        if (rapi !== t.value) t.value = rapi;
      }
    });

    $('btn-tambah').addEventListener('click', function () { tambahProduk({}, true); saatInputBerubah(); });
    $('btn-contoh').addEventListener('click', function () {
      isiForm({ mode: 'detail', produk: [CONTOH], kubikasi: {}, alokasi: 'kubikasi', pembulatan: {} });
      state.sudahHitung = true;
      jalankan(true);
    });
    $('btn-reset').addEventListener('click', function () {
      isiForm({ mode: state.mode, produk: [{}], kubikasi: {}, alokasi: 'kubikasi', pembulatan: {} });
      state.sudahHitung = false;
      state.hasil = null;
      bersihkanGalat();
      try { localStorage.removeItem(KUNCI_DRAF); } catch (e) { /* abaikan */ }
      renderKosong('Isi data barang lalu tekan Hitung.');
    });
    $('btn-simpan').addEventListener('click', simpanRiwayat);
    $('btn-excel').addEventListener('click', eksporExcel);
    $('btn-cetak').addEventListener('click', function () { window.print(); });
    $('riwayat-list').addEventListener('click', aksiRiwayat);
  }

  function mulai() {
    if (!H) {
      document.getElementById('hasil').innerHTML = '<div class="galat-box">Mesin perhitungan gagal dimuat. Muat ulang halaman.</div>';
      return;
    }
    pasang();
    var draf = bacaLokal(KUNCI_DRAF, null);
    if (draf && typeof draf === 'object') {
      isiForm(draf);
    } else {
      tambahProduk({}, false);
    }
    renderRiwayat();
    muatTarif().then(function () {
      if (draf) {
        // Hitung diam-diam: tampilkan hasil jika draf lengkap, tanpa memunculkan galat.
        jalankan(false);
      }
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mulai);
  } else {
    mulai();
  }
})();
