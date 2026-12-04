/*
 * PNJ Costing — mesin perhitungan Ongkir & HPP (Kapal Cepat vs Loose Cargo).
 *
 * Murni perhitungan: tidak menyentuh DOM, sehingga bisa diuji di Node
 * (lihat tes/uji.js) dan dipakai di browser (window.PNJHitung).
 *
 * Semua angka disimpan sebagai Decimal penuh (decimal.js). Pembulatan hanya
 * dilakukan oleh fungsi format* saat ditampilkan, sesuai spesifikasi:
 *   nominal  -> Rupiah terdekat
 *   persen   -> 2 desimal
 *   kubikasi -> 4 desimal
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./vendor/decimal.js'));
  } else {
    root.PNJHitung = factory(root.Decimal);
  }
})(typeof self !== 'undefined' ? self : this, function (DecimalBase) {
  'use strict';

  if (!DecimalBase) {
    throw new Error('decimal.js belum dimuat.');
  }

  var D = DecimalBase.clone({ precision: 40, rounding: DecimalBase.ROUND_HALF_UP });
  var NOL = new D(0);
  var SERATUS = new D(100);
  var SEJUTA = new D(1000000);

  var MODE_ASURANSI = ['flat_di_bawah_batas', 'minimum'];

  /* ------------------------------------------------------------------ */
  /* Parsing angka (format Indonesia maupun format biasa)               */
  /* ------------------------------------------------------------------ */

  function cekGrup(bagian) {
    // bagian[0] 1–3 digit, sisanya tepat 3 digit.
    if (!/^\d{1,3}$/.test(bagian[0])) return false;
    for (var i = 1; i < bagian.length; i++) {
      if (!/^\d{3}$/.test(bagian[i])) return false;
    }
    return true;
  }

  /**
   * Ubah teks menjadi Decimal.
   * Diterima: "1.054.000", "1054000", "29,5", "29.5", "Rp1.054.000",
   *           "1.054.000,50", "1,054,000.50", "-5".
   * Aturan titik tunggal: "1.054" / "100.000" (tepat 3 digit di belakang
   * titik dan depan bukan 0) dibaca sebagai pemisah ribuan (gaya Indonesia);
   * "29.5", "1.0005", "0.125" dibaca sebagai desimal.
   * @returns {{status:'kosong'}|{status:'salah'}|{status:'ok', nilai:D}}
   */
  function parseAngka(teks) {
    if (teks === null || teks === undefined) return { status: 'kosong' };
    if (typeof teks === 'number') {
      return isFinite(teks) ? { status: 'ok', nilai: new D(teks) } : { status: 'salah' };
    }
    var s = String(teks).replace(/[\s ]/g, '');
    s = s.replace(/^rp\.?/i, '');
    if (s === '') return { status: 'kosong' };

    var negatif = false;
    if (s.charAt(0) === '-' || s.charAt(0) === '−') {
      negatif = true;
      s = s.slice(1);
    } else if (s.charAt(0) === '+') {
      s = s.slice(1);
    }
    if (s === '' || !/^[0-9.,]+$/.test(s) || !/\d/.test(s)) return { status: 'salah' };

    var adaTitik = s.indexOf('.') !== -1;
    var adaKoma = s.indexOf(',') !== -1;
    var bersih;

    if (adaTitik && adaKoma) {
      var desimal = s.lastIndexOf('.') > s.lastIndexOf(',') ? '.' : ',';
      var ribuan = desimal === '.' ? ',' : '.';
      var pos = s.lastIndexOf(desimal);
      var depan = s.slice(0, pos);
      var belakang = s.slice(pos + 1);
      if (depan.indexOf(desimal) !== -1 || belakang.indexOf(ribuan) !== -1) return { status: 'salah' };
      if (!cekGrup(depan.split(ribuan)) || !/^\d+$/.test(belakang)) return { status: 'salah' };
      bersih = depan.split(ribuan).join('') + '.' + belakang;
    } else if (adaKoma || adaTitik) {
      var pemisah = adaKoma ? ',' : '.';
      var bagian = s.split(pemisah);
      if (bagian.length > 2) {
        if (!cekGrup(bagian)) return { status: 'salah' };
        bersih = bagian.join('');
      } else {
        var a = bagian[0];
        var b = bagian[1];
        if (b === '' || (a === '' && b === '')) return { status: 'salah' };
        var ribuanTunggal = pemisah === '.' && b.length === 3 && /^[1-9]\d{0,2}$/.test(a);
        if (ribuanTunggal) {
          bersih = a + b;
        } else {
          bersih = (a === '' ? '0' : a) + '.' + b;
        }
      }
    } else {
      bersih = s;
    }

    if (!/^\d+(\.\d+)?$/.test(bersih)) return { status: 'salah' };
    var nilai = new D(bersih);
    if (negatif) nilai = nilai.neg();
    return { status: 'ok', nilai: nilai };
  }

  /* ------------------------------------------------------------------ */
  /* Validasi field                                                       */
  /* ------------------------------------------------------------------ */

  var FIELD_PRODUK = [
    { kunci: 'ctn', label: 'Jumlah CTN', bulat: true, aturan: 'positif' },
    { kunci: 'isi', label: 'Isi per CTN', bulat: true, aturan: 'positif' },
    { kunci: 'panjang', label: 'Panjang karton', bulat: false, aturan: 'positif', sumber: 'dimensi' },
    { kunci: 'lebar', label: 'Lebar karton', bulat: false, aturan: 'positif', sumber: 'dimensi' },
    { kunci: 'tinggi', label: 'Tinggi karton', bulat: false, aturan: 'positif', sumber: 'dimensi' },
    { kunci: 'refCtn', label: 'Jumlah CTN referensi', bulat: true, aturan: 'positif', sumber: 'referensi' },
    { kunci: 'refM3', label: 'Kubikasi referensi', bulat: false, aturan: 'positif', sumber: 'referensi' },
    { kunci: 'modal', label: 'Modal per CTN', bulat: false, aturan: 'nonnegatif' }
  ];

  // CTN bonus (gratis, mis. promo beli 20 gratis 1): ikut dikirim, tidak ikut invoice.
  var FIELD_BONUS = { kunci: 'bonus', label: 'CTN bonus', bulat: true, aturan: 'nonnegatif' };

  /**
   * Modal efektif per CTN bila ada CTN bonus:
   * (modal per CTN × CTN dibayar) ÷ (CTN dibayar + CTN bonus).
   */
  function modalEfektif(modal, ctnBayar, bonus) {
    if (bonus.isZero()) return modal;
    return modal.times(ctnBayar).div(ctnBayar.plus(bonus));
  }

  /**
   * Validasi satu field angka.
   * @returns {{nilai:D|null, pesan:string|null}} nilai null jika kosong (opsional) atau salah.
   */
  function validasiAngka(teks, def, wajib) {
    var p = parseAngka(teks);
    if (p.status === 'kosong') {
      return { nilai: null, pesan: wajib ? def.label + ' wajib diisi' : null };
    }
    if (p.status === 'salah') {
      return { nilai: null, pesan: def.label + ' harus berupa angka' };
    }
    var v = p.nilai;
    if (def.aturan === 'positif' && v.lte(0)) {
      return { nilai: null, pesan: def.label + ' harus lebih dari 0' };
    }
    if (def.aturan === 'nonnegatif' && v.lt(0)) {
      return { nilai: null, pesan: def.label + ' tidak boleh negatif' };
    }
    if (def.bulat && !v.isInteger()) {
      return { nilai: null, pesan: def.label + ' harus bilangan bulat' };
    }
    return { nilai: v, pesan: null };
  }

  /* ------------------------------------------------------------------ */
  /* Tarif                                                                */
  /* ------------------------------------------------------------------ */

  /**
   * Periksa dan normalkan konfigurasi tarif (tarif.json).
   * @throws Error dengan pesan berbahasa Indonesia jika tidak valid.
   */
  function siapkanTarif(cfg) {
    if (!cfg || typeof cfg !== 'object') throw new Error('Konfigurasi tarif kosong.');
    if (!cfg.metode || typeof cfg.metode !== 'object') throw new Error('Konfigurasi tarif tidak punya bagian "metode".');
    var kunci = Object.keys(cfg.metode);
    if (kunci.length < 2) throw new Error('Konfigurasi tarif harus punya minimal 2 metode untuk dibandingkan.');
    var metode = [];
    kunci.forEach(function (k) {
      var m = cfg.metode[k];
      var t = parseAngka(m && m.tarif_per_m3);
      var d = parseAngka(m && m.biaya_dokumen);
      if (!m || typeof m.label !== 'string' || !m.label.trim()) throw new Error('Metode "' + k + '" tidak punya label.');
      if (t.status !== 'ok' || t.nilai.lt(0)) throw new Error('Tarif per m³ untuk "' + m.label + '" tidak valid.');
      if (d.status !== 'ok' || d.nilai.lt(0)) throw new Error('Biaya dokumen untuk "' + m.label + '" tidak valid.');
      metode.push({ kunci: k, label: m.label.trim(), tarifPerM3: t.nilai, biayaDokumen: d.nilai });
    });
    var a = cfg.asuransi || {};
    var persen = parseAngka(a.persen);
    var batas = parseAngka(a.batas_invoice);
    var flat = parseAngka(a.biaya_flat_di_bawah_batas);
    if (persen.status !== 'ok' || persen.nilai.lt(0)) throw new Error('Persen asuransi tidak valid.');
    if (batas.status !== 'ok' || batas.nilai.lt(0)) throw new Error('Batas invoice asuransi tidak valid.');
    if (flat.status !== 'ok' || flat.nilai.lt(0)) throw new Error('Biaya asuransi flat tidak valid.');
    var mode = a.mode || 'flat_di_bawah_batas';
    if (MODE_ASURANSI.indexOf(mode) === -1) {
      throw new Error('Mode asuransi "' + mode + '" tidak dikenal. Pilih: ' + MODE_ASURANSI.join(' atau ') + '.');
    }
    return {
      berlakuMulai: cfg.berlaku_mulai || '',
      metode: metode,
      asuransi: { persen: persen.nilai, batas: batas.nilai, flat: flat.nilai, mode: mode },
      riwayat: Array.isArray(cfg.riwayat) ? cfg.riwayat : []
    };
  }

  function hitungAsuransi(invoice, as) {
    var proporsional = invoice.times(as.persen);
    if (as.mode === 'minimum') {
      return D.max(proporsional, as.flat);
    }
    return invoice.lt(as.batas) ? as.flat : proporsional;
  }

  function keteranganAsuransi(as) {
    var persen = formatPersen(as.persen.times(100));
    var flat = formatRp(as.flat);
    var batas = formatRp(as.batas);
    if (as.mode === 'minimum') {
      return 'Asuransi = ' + persen + ' × invoice, minimal ' + flat + '.';
    }
    return 'Asuransi = ' + flat + ' jika invoice < ' + batas + ', selain itu ' + persen + ' × invoice.';
  }

  /* ------------------------------------------------------------------ */
  /* Pembulatan kubikasi (opsional)                                      */
  /* ------------------------------------------------------------------ */

  function siapkanPembulatan(opsi, galat) {
    var hasil = { aktif: false, kelipatan: null, minimal: null };
    if (!opsi || !opsi.aktif) return hasil;
    var k = validasiAngka(opsi.kelipatan, { label: 'Kelipatan pembulatan', aturan: 'positif' }, false);
    var m = validasiAngka(opsi.minimal, { label: 'Kubikasi minimal', aturan: 'positif' }, false);
    if (k.pesan) galat.push({ field: 'bulat-kelipatan', pesan: k.pesan });
    if (m.pesan) galat.push({ field: 'bulat-minimal', pesan: m.pesan });
    if (!k.pesan && !m.pesan && !k.nilai && !m.nilai) {
      galat.push({ field: 'bulat-kelipatan', pesan: 'Isi kelipatan atau kubikasi minimal untuk pembulatan' });
    }
    hasil.aktif = true;
    hasil.kelipatan = k.nilai;
    hasil.minimal = m.nilai;
    return hasil;
  }

  function terapkanPembulatan(k, b) {
    if (!b.aktif) return k;
    var hasil = k;
    if (b.kelipatan) hasil = hasil.div(b.kelipatan).ceil().times(b.kelipatan);
    if (b.minimal && hasil.lt(b.minimal)) hasil = b.minimal;
    return hasil;
  }

  /* ------------------------------------------------------------------ */
  /* Perbandingan antar metode                                           */
  /* ------------------------------------------------------------------ */

  function bandingkan(daftar, ambilTotal) {
    var urut = daftar.slice().sort(function (x, y) { return ambilTotal(x).cmp(ambilTotal(y)); });
    var murah = urut[0];
    var mahal = urut[urut.length - 1];
    var selisih = ambilTotal(mahal).minus(ambilTotal(murah));
    var hemat = ambilTotal(mahal).isZero() ? NOL : selisih.div(ambilTotal(mahal)).times(SERATUS);
    return {
      termurah: murah.kunci,
      termurahLabel: murah.label,
      termahal: mahal.kunci,
      termahalLabel: mahal.label,
      selisih: selisih,
      persenHemat: hemat,
      sama: selisih.isZero()
    };
  }

  /* ------------------------------------------------------------------ */
  /* Mode detail produk (satu atau banyak produk)                        */
  /* ------------------------------------------------------------------ */

  function hitungDetail(input, tarif) {
    var galat = [];
    var daftarRaw = Array.isArray(input.produk) ? input.produk : [];
    if (daftarRaw.length === 0) {
      return { galat: [{ field: 'produk', pesan: 'Tambahkan minimal satu produk' }] };
    }
    var banyak = daftarRaw.length > 1;
    var produk = [];

    daftarRaw.forEach(function (raw, i) {
      var awalan = banyak ? 'Produk ' + (i + 1) + ': ' : '';
      var nama = String(raw.nama === undefined || raw.nama === null ? '' : raw.nama).trim();
      if (!nama) galat.push({ produk: i, field: 'nama', pesan: awalan + 'Nama produk wajib diisi' });
      var sumber = raw.sumberKubik === 'referensi' ? 'referensi' : 'dimensi';
      var v = {};
      FIELD_PRODUK.forEach(function (def) {
        if (def.sumber && def.sumber !== sumber) return;
        var r = validasiAngka(raw[def.kunci], def, true);
        if (r.pesan) galat.push({ produk: i, field: def.kunci, pesan: awalan + r.pesan });
        v[def.kunci] = r.nilai;
      });
      var b = validasiAngka(raw.bonus, FIELD_BONUS, false);
      if (b.pesan) galat.push({ produk: i, field: 'bonus', pesan: awalan + b.pesan });
      v.bonus = b.nilai || NOL;
      produk.push({ nama: nama, sumber: sumber, v: v });
    });

    var bulat = siapkanPembulatan(input.pembulatan, galat);
    if (galat.length) return { galat: galat };

    var totalCtn = NOL, totalBonus = NOL, totalPcs = NOL, totalKubik = NOL, totalInvoice = NOL;
    produk = produk.map(function (p) {
      var v = p.v;
      var kubikCtn = p.sumber === 'referensi'
        ? v.refM3.div(v.refCtn)
        : v.panjang.times(v.lebar).times(v.tinggi).div(SEJUTA);
      var ctn = v.ctn.plus(v.bonus);
      var kubik = kubikCtn.times(ctn);
      var invoice = v.modal.times(v.ctn);
      var pcs = ctn.times(v.isi);
      var efektif = modalEfektif(v.modal, v.ctn, v.bonus);
      totalCtn = totalCtn.plus(ctn);
      totalBonus = totalBonus.plus(v.bonus);
      totalPcs = totalPcs.plus(pcs);
      totalKubik = totalKubik.plus(kubik);
      totalInvoice = totalInvoice.plus(invoice);
      return {
        nama: p.nama, sumberKubik: p.sumber,
        ctn: ctn, ctnBayar: v.ctn, bonus: v.bonus, isi: v.isi,
        panjang: v.panjang || null, lebar: v.lebar || null, tinggi: v.tinggi || null,
        refCtn: v.refCtn || null, refM3: v.refM3 || null,
        hargaBeliCtn: v.modal,
        modalCtn: efektif, modalPcs: efektif.div(v.isi),
        kubikCtn: kubikCtn, kubik: kubik, invoice: invoice, pcs: pcs
      };
    });

    var kubikDitagih = terapkanPembulatan(totalKubik, bulat);

    var dasar = input.alokasi === 'invoice' ? 'invoice' : 'kubikasi';
    var catatanAlokasi = null;
    if (banyak && dasar === 'invoice' && totalInvoice.isZero()) {
      dasar = 'kubikasi';
      catatanAlokasi = 'Total nilai invoice Rp0, jadi alokasi memakai kubikasi.';
    }
    produk.forEach(function (p) {
      p.porsiKubik = p.kubik.div(totalKubik);
      p.porsiAlokasi = dasar === 'invoice' ? p.invoice.div(totalInvoice) : p.porsiKubik;
    });

    var metode = tarif.metode.map(function (m) {
      var ongkos = kubikDitagih.times(m.tarifPerM3);
      var dokumen = m.biayaDokumen;
      var asuransi = hitungAsuransi(totalInvoice, tarif.asuransi);
      var total = ongkos.plus(dokumen).plus(asuransi);
      var perProduk = produk.map(function (p) {
        var biaya = ongkos.times(p.porsiKubik).plus(dokumen.plus(asuransi).times(p.porsiAlokasi));
        var tambahCtn = biaya.div(p.ctn);
        var hppCtn = p.modalCtn.plus(tambahCtn);
        return {
          biaya: biaya,
          tambahanCtn: tambahCtn,
          tambahanPcs: biaya.div(p.pcs),
          hppCtn: hppCtn,
          hppPcs: hppCtn.div(p.isi),
          kenaikan: p.invoice.isZero() ? null : biaya.div(p.invoice).times(SERATUS)
        };
      });
      return {
        kunci: m.kunci, label: m.label, tarifPerM3: m.tarifPerM3,
        ongkos: ongkos, dokumen: dokumen, asuransi: asuransi, total: total,
        tambahanCtn: total.div(totalCtn),
        tambahanPcs: total.div(totalPcs),
        kenaikan: totalInvoice.isZero() ? null : total.div(totalInvoice).times(SERATUS),
        produk: perProduk
      };
    });

    return {
      galat: [],
      hasil: {
        mode: 'detail',
        banyakProduk: banyak,
        produk: produk,
        totalCtn: totalCtn,
        totalBonus: totalBonus,
        totalPcs: totalPcs,
        kubikAktual: totalKubik,
        kubikDitagih: kubikDitagih,
        dibulatkan: bulat.aktif && !kubikDitagih.eq(totalKubik),
        pembulatan: bulat,
        totalInvoice: totalInvoice,
        alokasi: { dasar: dasar, catatan: catatanAlokasi },
        metode: metode,
        perbandingan: bandingkan(metode, function (m) { return m.total; }),
        lengkap: { asuransi: true, hpp: true },
        pesan: [],
        keteranganAsuransi: keteranganAsuransi(tarif.asuransi) + (tarif.asuransiDiubah ? " (diisi manual, berbeda dari tarif standar)" : ""),
        asuransiPersen: tarif.asuransi.persen,
        asuransiDiubah: !!tarif.asuransiDiubah
      }
    };
  }

  /* ------------------------------------------------------------------ */
  /* Mode hanya total kubikasi                                           */
  /* ------------------------------------------------------------------ */

  function hitungKubikasi(input, tarif) {
    var galat = [];
    var k = input.kubikasi || {};
    var kubik = validasiAngka(k.total, { label: 'Total kubikasi', aturan: 'positif' }, true);
    if (kubik.pesan) galat.push({ field: 'total', pesan: kubik.pesan });
    var inv = validasiAngka(k.invoice, { label: 'Nilai invoice', aturan: 'nonnegatif' }, false);
    if (inv.pesan) galat.push({ field: 'invoice', pesan: inv.pesan });
    var opsional = {};
    FIELD_PRODUK.forEach(function (def) {
      if (def.sumber) return;
      var r = validasiAngka(k[def.kunci], def, false);
      if (r.pesan) galat.push({ field: def.kunci, pesan: r.pesan });
      opsional[def.kunci] = r.nilai;
    });
    var bonusV = validasiAngka(k.bonus, FIELD_BONUS, false);
    if (bonusV.pesan) galat.push({ field: 'bonus', pesan: bonusV.pesan });
    var bulat = siapkanPembulatan(input.pembulatan, galat);
    if (galat.length) return { galat: galat };

    var nama = String(k.nama === undefined || k.nama === null ? '' : k.nama).trim();
    var ctn = opsional.ctn, isi = opsional.isi, modal = opsional.modal;
    var bonus = bonusV.nilai || NOL;
    // ctn = CTN dibayar; ctnTotal = dibayar + bonus (yang dikirim).
    var ctnTotal = ctn ? ctn.plus(bonus) : null;

    var invoice = null, sumberInvoice = null;
    if (inv.nilai !== null) {
      invoice = inv.nilai;
      sumberInvoice = 'input';
    } else if (ctn && modal !== null) {
      invoice = modal.times(ctn);
      sumberInvoice = 'modal_x_ctn';
    }

    var bisaHpp = ctn !== null && isi !== null && modal !== null;
    var pesan = [];
    if (invoice === null) {
      pesan.push('Biaya asuransi belum dihitung: isi nilai invoice (atau jumlah CTN dan modal per CTN).');
    }
    if (!bisaHpp) {
      var kurang = [];
      if (ctn === null) kurang.push('jumlah CTN');
      if (isi === null) kurang.push('isi per CTN');
      if (modal === null) kurang.push('modal per CTN');
      pesan.push('HPP belum dihitung: isi ' + gabungDaftar(kurang) + '.');
    }
    if (!bonus.isZero() && ctn === null) {
      pesan.push('CTN bonus diabaikan karena jumlah CTN belum diisi.');
    }
    if (sumberInvoice === 'input' && ctn && modal !== null &&
        !modal.times(ctn).toDecimalPlaces(0).eq(invoice.toDecimalPlaces(0))) {
      pesan.push('Nilai invoice yang diisi (' + formatRp(invoice) + ') berbeda dengan modal per CTN × jumlah CTN (' +
        formatRp(modal.times(ctn)) + '). Perhitungan memakai nilai invoice yang diisi.');
    }

    var kubikDitagih = terapkanPembulatan(kubik.nilai, bulat);
    var pcs = bisaHpp ? ctnTotal.times(isi) : null;
    var efektif = bisaHpp ? modalEfektif(modal, ctn, bonus) : null;

    var metode = tarif.metode.map(function (m) {
      var ongkos = kubikDitagih.times(m.tarifPerM3);
      var dokumen = m.biayaDokumen;
      var subtotal = ongkos.plus(dokumen);
      var asuransi = invoice === null ? null : hitungAsuransi(invoice, tarif.asuransi);
      var total = asuransi === null ? null : subtotal.plus(asuransi);
      var r = {
        kunci: m.kunci, label: m.label, tarifPerM3: m.tarifPerM3,
        ongkos: ongkos, dokumen: dokumen, subtotal: subtotal, asuransi: asuransi, total: total,
        kenaikan: total !== null && invoice !== null && !invoice.isZero() ? total.div(invoice).times(SERATUS) : null,
        tambahanCtn: null, tambahanPcs: null, hppCtn: null, hppPcs: null
      };
      if (bisaHpp && total !== null) {
        r.tambahanCtn = total.div(ctnTotal);
        r.tambahanPcs = total.div(pcs);
        r.hppCtn = efektif.plus(r.tambahanCtn);
        r.hppPcs = r.hppCtn.div(isi);
      }
      return r;
    });

    var adaTotal = invoice !== null;
    return {
      galat: [],
      hasil: {
        mode: 'kubikasi',
        nama: nama,
        kubikAktual: kubik.nilai,
        kubikDitagih: kubikDitagih,
        dibulatkan: bulat.aktif && !kubikDitagih.eq(kubik.nilai),
        pembulatan: bulat,
        totalCtn: ctnTotal, totalBonus: ctn ? bonus : NOL, ctnBayar: ctn, totalPcs: pcs, isi: isi,
        hargaBeliCtn: modal,
        modalCtn: efektif, modalPcs: bisaHpp ? efektif.div(isi) : null,
        totalInvoice: invoice, sumberInvoice: sumberInvoice,
        metode: metode,
        perbandingan: bandingkan(metode, function (m) { return adaTotal ? m.total : m.subtotal; }),
        dasarPerbandingan: adaTotal ? 'total' : 'subtotal',
        lengkap: { asuransi: adaTotal, hpp: bisaHpp && adaTotal },
        pesan: pesan,
        keteranganAsuransi: keteranganAsuransi(tarif.asuransi) + (tarif.asuransiDiubah ? " (diisi manual, berbeda dari tarif standar)" : ""),
        asuransiPersen: tarif.asuransi.persen,
        asuransiDiubah: !!tarif.asuransiDiubah
      }
    };
  }

  function gabungDaftar(arr) {
    if (arr.length <= 1) return arr.join('');
    return arr.slice(0, -1).join(', ') + ' dan ' + arr[arr.length - 1];
  }

  /**
   * Titik masuk utama.
   * @param {object} input {mode:'detail'|'kubikasi', produk:[...], kubikasi:{...}, alokasi, pembulatan}
   * @param {object} tarif hasil siapkanTarif()
   * @returns {{galat:Array<{field:string,pesan:string,produk?:number}>, hasil?:object}}
   */
  function hitung(input, tarif) {
    if (!tarif || !tarif.metode) throw new Error('Tarif belum disiapkan (panggil siapkanTarif).');
    input = input || {};
    var ubah = terapkanAsuransiInput(input.asuransi, tarif);
    if (ubah.galat.length) return { galat: ubah.galat };
    return input.mode === 'kubikasi' ? hitungKubikasi(input, ubah.tarif) : hitungDetail(input, ubah.tarif);
  }

  /**
   * Asuransi yang diisi pengguna di halaman (opsional) menimpa tarif.json
   * untuk perhitungan ini saja.
   *   persen: dalam persen, mis. "0,15" = 0,15%
   *   flat  : Rupiah untuk invoice di bawah batas (atau minimal, sesuai mode)
   */
  function terapkanAsuransiInput(a, tarif) {
    var galat = [];
    if (!a) return { tarif: tarif, galat: galat };
    var p = validasiAngka(a.persen, { label: 'Persen asuransi', aturan: 'nonnegatif' }, false);
    var f = validasiAngka(a.flat, { label: 'Asuransi minimal', aturan: 'nonnegatif' }, false);
    if (p.pesan) galat.push({ field: 'as-persen', pesan: p.pesan });
    else if (p.nilai !== null && p.nilai.gt(100)) galat.push({ field: 'as-persen', pesan: 'Persen asuransi tidak boleh lebih dari 100' });
    if (f.pesan) galat.push({ field: 'as-flat', pesan: f.pesan });
    if (galat.length || (p.nilai === null && f.nilai === null)) return { tarif: tarif, galat: galat };
    var as = {
      persen: p.nilai !== null ? p.nilai.div(SERATUS) : tarif.asuransi.persen,
      batas: tarif.asuransi.batas,
      flat: f.nilai !== null ? f.nilai : tarif.asuransi.flat,
      mode: tarif.asuransi.mode
    };
    var salinan = {};
    Object.keys(tarif).forEach(function (k) { salinan[k] = tarif[k]; });
    salinan.asuransi = as;
    salinan.asuransiDiubah = !as.persen.eq(tarif.asuransi.persen) || !as.flat.eq(tarif.asuransi.flat);
    return { tarif: salinan, galat: galat };
  }

  /* ------------------------------------------------------------------ */
  /* Format tampilan                                                     */
  /* ------------------------------------------------------------------ */

  function keD(x) {
    return x instanceof D ? x : new D(x);
  }

  function kelompokRibuan(digit) {
    return digit.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  }

  function formatAngka(x, desimal) {
    if (x === null || x === undefined) return '–';
    var d = keD(x);
    var s = d.toFixed(desimal || 0, D.ROUND_HALF_UP);
    var neg = s.charAt(0) === '-';
    if (neg) s = s.slice(1);
    var bagian = s.split('.');
    var hasil = kelompokRibuan(bagian[0]) + (bagian[1] ? ',' + bagian[1] : '');
    if (neg && !/^[0.,]+$/.test(hasil)) hasil = '-' + hasil;
    return hasil;
  }

  function formatRp(x) {
    if (x === null || x === undefined) return '–';
    var s = formatAngka(x, 0);
    return s.charAt(0) === '-' ? '-Rp' + s.slice(1) : 'Rp' + s;
  }

  function formatPersen(x) {
    if (x === null || x === undefined) return '–';
    return formatAngka(x, 2) + '%';
  }

  function formatM3(x) {
    if (x === null || x === undefined) return '–';
    return formatAngka(x, 4) + ' m³';
  }

  /** Angka input yang dirapikan untuk ditampilkan kembali di field (tanpa pembulatan). */
  function formatInput(x) {
    if (x === null || x === undefined) return '';
    var d = keD(x);
    var s = d.toFixed();
    var bagian = s.replace('-', '').split('.');
    return (d.isNeg() ? '-' : '') + kelompokRibuan(bagian[0]) + (bagian[1] ? ',' + bagian[1] : '');
  }

  return {
    Decimal: D,
    MODE_ASURANSI: MODE_ASURANSI,
    parseAngka: parseAngka,
    siapkanTarif: siapkanTarif,
    hitungAsuransi: hitungAsuransi,
    keteranganAsuransi: keteranganAsuransi,
    hitung: hitung,
    formatAngka: formatAngka,
    formatRp: formatRp,
    formatPersen: formatPersen,
    formatM3: formatM3,
    formatInput: formatInput
  };
});
