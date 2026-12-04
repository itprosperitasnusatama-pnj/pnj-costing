#!/usr/bin/env node
/*
 * Uji perhitungan PNJ Costing terhadap data uji di spesifikasi (bagian 5).
 * Jalankan:  node tes/uji.js           (ringkas)
 *            node tes/uji.js --verbose (tampilkan setiap pengecekan)
 * Keluar dengan kode 1 jika ada yang gagal.
 */
'use strict';

var path = require('path');
var fs = require('fs');
var H = require(path.join(__dirname, '..', 'hitung.js'));

var verbose = process.argv.indexOf('--verbose') !== -1 || process.argv.indexOf('-v') !== -1;
var lulus = 0;
var gagal = [];

function cek(nama, aktual, harapan) {
  if (aktual === harapan) {
    lulus++;
    if (verbose) console.log('  ok   ' + nama + ' = ' + aktual);
  } else {
    gagal.push(nama + ': dapat "' + aktual + '", harusnya "' + harapan + '"');
    console.log('  GAGAL ' + nama + ': dapat "' + aktual + '", harusnya "' + harapan + '"');
  }
}

function bagian(judul) {
  console.log('\n' + judul);
}

var cfg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'tarif.json'), 'utf8'));
var tarif = H.siapkanTarif(cfg);
var rp = H.formatRp, pct = H.formatPersen, m3 = H.formatM3, n = function (x) { return H.formatAngka(x, 0); };

function metode(h, kunci) {
  return h.metode.filter(function (m) { return m.kunci === kunci; })[0];
}

var produkDasar = { nama: 'DaVinci Vanilla', ctn: '50', isi: '12', panjang: '29', lebar: '23', tinggi: '30', modal: '1054000' };

/* ---------------- Kasus 1 ---------------- */
bagian('Kasus 1: invoice di bawah Rp100 juta');
(function () {
  var r = H.hitung({ mode: 'detail', produk: [produkDasar] }, tarif);
  cek('tanpa galat', r.galat.length, 0);
  var h = r.hasil;
  var kc = metode(h, 'kapal_cepat'), lc = metode(h, 'loose_cargo');
  var p = h.produk[0];
  cek('total CTN', n(h.totalCtn), '50');
  cek('total PCS', n(h.totalPcs), '600');
  cek('total kubikasi', m3(h.kubikAktual), '1,0005 m³');
  cek('total invoice', rp(h.totalInvoice), 'Rp52.700.000');
  cek('KC ongkos', rp(kc.ongkos), 'Rp1.300.650');
  cek('LC ongkos', rp(lc.ongkos), 'Rp620.310');
  cek('KC dokumen', rp(kc.dokumen), 'Rp700.000');
  cek('LC dokumen', rp(lc.dokumen), 'Rp600.000');
  cek('KC asuransi', rp(kc.asuransi), 'Rp100.000');
  cek('LC asuransi', rp(lc.asuransi), 'Rp100.000');
  cek('KC total', rp(kc.total), 'Rp2.100.650');
  cek('LC total', rp(lc.total), 'Rp1.320.310');
  cek('modal per CTN', rp(p.modalCtn), 'Rp1.054.000');
  cek('modal per PCS', rp(p.modalPcs), 'Rp87.833');
  cek('KC tambahan/CTN', rp(kc.produk[0].tambahanCtn), 'Rp42.013');
  cek('LC tambahan/CTN', rp(lc.produk[0].tambahanCtn), 'Rp26.406');
  cek('KC tambahan/PCS', rp(kc.produk[0].tambahanPcs), 'Rp3.501');
  cek('LC tambahan/PCS', rp(lc.produk[0].tambahanPcs), 'Rp2.201');
  cek('KC HPP/CTN', rp(kc.produk[0].hppCtn), 'Rp1.096.013');
  cek('LC HPP/CTN', rp(lc.produk[0].hppCtn), 'Rp1.080.406');
  cek('KC HPP/PCS', rp(kc.produk[0].hppPcs), 'Rp91.334');
  cek('LC HPP/PCS', rp(lc.produk[0].hppPcs), 'Rp90.034');
  cek('KC kenaikan', pct(kc.kenaikan), '3,99%');
  cek('LC kenaikan', pct(lc.kenaikan), '2,51%');
  cek('selisih', rp(h.perbandingan.selisih), 'Rp780.340');
  cek('penghematan', pct(h.perbandingan.persenHemat), '37,15%');
  cek('paling ekonomis', h.perbandingan.termurahLabel, 'Loose Cargo');
})();

/* ---------------- Kasus 2 ---------------- */
bagian('Kasus 2: invoice di atas Rp100 juta');
(function () {
  var input = Object.assign({}, produkDasar, { ctn: '100' });
  var r = H.hitung({ mode: 'detail', produk: [input] }, tarif);
  cek('tanpa galat', r.galat.length, 0);
  var h = r.hasil;
  var kc = metode(h, 'kapal_cepat'), lc = metode(h, 'loose_cargo');
  cek('total PCS', n(h.totalPcs), '1.200');
  cek('total kubikasi', m3(h.kubikAktual), '2,0010 m³');
  cek('total invoice', rp(h.totalInvoice), 'Rp105.400.000');
  cek('KC ongkos', rp(kc.ongkos), 'Rp2.601.300');
  cek('LC ongkos', rp(lc.ongkos), 'Rp1.240.620');
  cek('KC asuransi', rp(kc.asuransi), 'Rp158.100');
  cek('LC asuransi', rp(lc.asuransi), 'Rp158.100');
  cek('KC total', rp(kc.total), 'Rp3.459.400');
  cek('LC total', rp(lc.total), 'Rp1.998.720');
  cek('KC tambahan/PCS', rp(kc.produk[0].tambahanPcs), 'Rp2.883');
  cek('LC tambahan/PCS', rp(lc.produk[0].tambahanPcs), 'Rp1.666');
  cek('KC kenaikan', pct(kc.kenaikan), '3,28%');
  cek('LC kenaikan', pct(lc.kenaikan), '1,90%');
  cek('selisih', rp(h.perbandingan.selisih), 'Rp1.460.680');
  cek('penghematan', pct(h.perbandingan.persenHemat), '42,22%');
  cek('paling ekonomis', h.perbandingan.termurahLabel, 'Loose Cargo');
})();

/* ---------------- Kasus 3 ---------------- */
bagian('Kasus 3: hanya total kubikasi');
(function () {
  var r = H.hitung({ mode: 'kubikasi', kubikasi: { total: '1,5' } }, tarif);
  cek('tanpa galat', r.galat.length, 0);
  var h = r.hasil;
  var kc = metode(h, 'kapal_cepat'), lc = metode(h, 'loose_cargo');
  cek('KC ongkos', rp(kc.ongkos), 'Rp1.950.000');
  cek('LC ongkos', rp(lc.ongkos), 'Rp930.000');
  cek('KC dokumen', rp(kc.dokumen), 'Rp700.000');
  cek('LC dokumen', rp(lc.dokumen), 'Rp600.000');
  cek('KC subtotal', rp(kc.subtotal), 'Rp2.650.000');
  cek('LC subtotal', rp(lc.subtotal), 'Rp1.530.000');
  cek('asuransi belum dihitung', kc.asuransi, null);
  cek('HPP belum dihitung', h.lengkap.hpp, false);
  cek('pesan asuransi ada', /asuransi/i.test(h.pesan.join(' ')), true);
  cek('pesan HPP menyebut ketiga field', /jumlah CTN, isi per CTN dan modal per CTN/.test(h.pesan.join(' ')), true);
  cek('paling ekonomis (subtotal)', h.perbandingan.termurahLabel, 'Loose Cargo');
})();

bagian('Kasus 3b: total kubikasi + data lengkap sama dengan kasus 1');
(function () {
  var r = H.hitung({ mode: 'kubikasi', kubikasi: { total: '1,0005', ctn: '50', isi: '12', modal: '1.054.000' } }, tarif);
  cek('tanpa galat', r.galat.length, 0);
  var h = r.hasil;
  var lc = metode(h, 'loose_cargo');
  cek('invoice dari modal × CTN', rp(h.totalInvoice), 'Rp52.700.000');
  cek('LC total', rp(lc.total), 'Rp1.320.310');
  cek('LC HPP/PCS', rp(lc.hppPcs), 'Rp90.034');
  cek('tanpa pesan kekurangan', h.pesan.length, 0);
})();

/* ---------------- Validasi ---------------- */
bagian('Kasus validasi');
function pesanPertama(ubah) {
  var p = Object.assign({}, produkDasar, ubah);
  var r = H.hitung({ mode: 'detail', produk: [p] }, tarif);
  return r.galat.length ? r.galat[0].pesan : '(tidak ada galat)';
}
cek('CTN kosong', pesanPertama({ ctn: '' }), 'Jumlah CTN wajib diisi');
cek('CTN = 0', pesanPertama({ ctn: '0' }), 'Jumlah CTN harus lebih dari 0');
cek('Isi = 0', pesanPertama({ isi: '0' }), 'Isi per CTN harus lebih dari 0');
cek('Panjang = -5', pesanPertama({ panjang: '-5' }), 'Panjang karton harus lebih dari 0');
cek('Modal = abc', pesanPertama({ modal: 'abc' }), 'Modal per CTN harus berupa angka');
cek('Nama kosong', pesanPertama({ nama: '  ' }), 'Nama produk wajib diisi');
cek('CTN pecahan', pesanPertama({ ctn: '2,5' }), 'Jumlah CTN harus bilangan bulat');
cek('Modal negatif', pesanPertama({ modal: '-1' }), 'Modal per CTN tidak boleh negatif');
cek('Modal 0 boleh', pesanPertama({ modal: '0' }), '(tidak ada galat)');
cek('kubikasi kosong', H.hitung({ mode: 'kubikasi', kubikasi: {} }, tarif).galat[0].pesan, 'Total kubikasi wajib diisi');

/* ---------------- Parsing angka ---------------- */
bagian('Parsing angka');
function p(s) {
  var r = H.parseAngka(s);
  return r.status === 'ok' ? r.nilai.toString() : r.status;
}
cek('1.054.000', p('1.054.000'), '1054000');
cek('1054000', p('1054000'), '1054000');
cek('29,5', p('29,5'), '29.5');
cek('29.5', p('29.5'), '29.5');
cek('Rp1.054.000', p('Rp1.054.000'), '1054000');
cek('Rp 100.000', p('Rp 100.000'), '100000');
cek('1.054.000,50', p('1.054.000,50'), '1054000.5');
cek('1,054,000.50', p('1,054,000.50'), '1054000.5');
cek('1,0005', p('1,0005'), '1.0005');
cek('1.0005', p('1.0005'), '1.0005');
cek('0.125', p('0.125'), '0.125');
cek('100.000 (ribuan)', p('100.000'), '100000');
cek(',5', p(',5'), '0.5');
cek('-5', p('-5'), '-5');
cek('kosong', p('   '), 'kosong');
cek('abc', p('abc'), 'salah');
cek('1.05.4', p('1.05.4'), 'salah');
cek('1,2,3', p('1,2,3'), 'salah');
cek('12a', p('12a'), 'salah');
cek('titik saja', p('.'), 'salah');

/* ---------------- Format ---------------- */
bagian('Format tampilan');
cek('Rp pembulatan ke atas', rp(new H.Decimal('87833.5')), 'Rp87.834');
cek('Rp nol', rp(0), 'Rp0');
cek('persen', pct(new H.Decimal('2.50525')), '2,51%');
cek('m3', m3(new H.Decimal('1.0005')), '1,0005 m³');
cek('input', H.formatInput(new H.Decimal('1054000.5')), '1.054.000,5');

/* ---------------- Asuransi ---------------- */
bagian('Aturan asuransi');
(function () {
  var D = H.Decimal;
  var flat = H.siapkanTarif(cfg).asuransi;
  var minCfg = JSON.parse(JSON.stringify(cfg));
  minCfg.asuransi.mode = 'minimum';
  var minimum = H.siapkanTarif(minCfg).asuransi;
  cek('flat: 80 juta', rp(H.hitungAsuransi(new D(80000000), flat)), 'Rp100.000');
  cek('flat: tepat 100 juta', rp(H.hitungAsuransi(new D(100000000), flat)), 'Rp150.000');
  cek('minimum: 40 juta', rp(H.hitungAsuransi(new D(40000000), minimum)), 'Rp100.000');
  cek('minimum: 80 juta', rp(H.hitungAsuransi(new D(80000000), minimum)), 'Rp120.000');
  var salah = JSON.parse(JSON.stringify(cfg));
  salah.asuransi.mode = 'lain';
  var pesan = '';
  try { H.siapkanTarif(salah); } catch (e) { pesan = e.message; }
  cek('mode tidak dikenal ditolak', /tidak dikenal/.test(pesan), true);
})();

/* ---------------- Pembulatan kubikasi ---------------- */
bagian('Pembulatan kubikasi (opsional)');
(function () {
  var r = H.hitung({ mode: 'detail', produk: [produkDasar], pembulatan: { aktif: true, kelipatan: '0,1' } }, tarif);
  cek('1,0005 -> 1,1', m3(r.hasil.kubikDitagih), '1,1000 m³');
  cek('kubikasi aktual tetap', m3(r.hasil.kubikAktual), '1,0005 m³');
  cek('LC ongkos pakai 1,1', rp(metode(r.hasil, 'loose_cargo').ongkos), 'Rp682.000');
  var r2 = H.hitung({ mode: 'kubikasi', kubikasi: { total: '0,4' }, pembulatan: { aktif: true, minimal: '1' } }, tarif);
  cek('minimal 1 m³', m3(r2.hasil.kubikDitagih), '1,0000 m³');
  var r3 = H.hitung({ mode: 'kubikasi', kubikasi: { total: '0,4' }, pembulatan: { aktif: true } }, tarif);
  cek('pembulatan aktif tanpa angka ditolak', r3.galat.length > 0, true);
})();

/* ---------------- Banyak produk ---------------- */
bagian('Banyak produk');
(function () {
  var a = produkDasar;
  var b = { nama: 'Produk B', ctn: '20', isi: '24', panjang: '40', lebar: '30', tinggi: '25', modal: '500.000' };
  var r = H.hitung({ mode: 'detail', produk: [a, b], alokasi: 'kubikasi' }, tarif);
  cek('tanpa galat', r.galat.length, 0);
  var h = r.hasil;
  // kubik B = 0,03 × 20 = 0,6 ; total 1,6005
  cek('total kubikasi gabungan', m3(h.kubikAktual), '1,6005 m³');
  cek('total invoice gabungan', rp(h.totalInvoice), 'Rp62.700.000');
  var lc = metode(h, 'loose_cargo');
  var jumlahAlokasi = lc.produk[0].biaya.plus(lc.produk[1].biaya);
  cek('alokasi kubikasi = total', jumlahAlokasi.eq(lc.total), true);
  var ri = H.hitung({ mode: 'detail', produk: [a, b], alokasi: 'invoice' }, tarif);
  var lci = metode(ri.hasil, 'loose_cargo');
  cek('alokasi invoice = total', lci.produk[0].biaya.plus(lci.produk[1].biaya).eq(lci.total), true);
  cek('dasar alokasi invoice', ri.hasil.alokasi.dasar, 'invoice');
  var rg = H.hitung({ mode: 'detail', produk: [a, Object.assign({}, b, { ctn: '0' })] }, tarif);
  cek('galat diberi nomor produk', rg.galat[0].pesan, 'Produk 2: Jumlah CTN harus lebih dari 0');
})();

/* ---------------- Kasus nyata: Ovomaltine ---------------- */
bagian('Ovomaltine 680 gr: 500 CTN, ukuran karton');
(function () {
  var r = H.hitung({ mode: 'detail', produk: [{ nama: 'Ovomaltine 680 gr', ctn: '500', isi: '6', panjang: '42', lebar: '27', tinggi: '16', modal: '786.600' }] }, tarif);
  var h = r.hasil, kc = metode(h, 'kapal_cepat'), lc = metode(h, 'loose_cargo');
  cek('kubikasi', m3(h.kubikAktual), '9,0720 m³');
  cek('asuransi', rp(lc.asuransi), 'Rp589.950');
  cek('LC total', rp(lc.total), 'Rp6.814.590');
  cek('KC total', rp(kc.total), 'Rp13.083.550');
  cek('LC HPP/PCS', rp(lc.produk[0].hppPcs), 'Rp133.372');
  cek('selisih', rp(h.perbandingan.selisih), 'Rp6.268.960');
})();

bagian('Ovomaltine: 500 dibayar + 25 bonus, kubikasi dari invoice 315 CTN = 2,95 m³');
(function () {
  var r = H.hitung({ mode: 'detail', produk: [{ nama: 'Ovomaltine 680 gr', ctn: '500', bonus: '25', isi: '6',
    sumberKubik: 'referensi', refCtn: '315', refM3: '2,95', modal: '786.600' }] }, tarif);
  cek('tanpa galat', r.galat.length, 0);
  var h = r.hasil, kc = metode(h, 'kapal_cepat'), lc = metode(h, 'loose_cargo'), p = h.produk[0];
  cek('total CTN termasuk bonus', n(h.totalCtn), '525');
  cek('total bonus', n(h.totalBonus), '25');
  cek('total PCS', n(h.totalPcs), '3.150');
  cek('kubikasi per CTN', p.kubikCtn.toFixed(10), new H.Decimal('2.95').div(315).toFixed(10));
  cek('kubikasi 525 CTN', m3(h.kubikAktual), '4,9167 m³');
  cek('invoice hanya CTN dibayar', rp(h.totalInvoice), 'Rp393.300.000');
  cek('harga beli per CTN', rp(p.hargaBeliCtn), 'Rp786.600');
  cek('modal efektif per CTN', rp(p.modalCtn), 'Rp749.143');
  cek('LC ongkos', rp(lc.ongkos), 'Rp3.048.333');
  cek('LC total', rp(lc.total), 'Rp4.238.283');
  cek('KC total', rp(kc.total), 'Rp7.681.617');
  cek('LC HPP/CTN', rp(lc.produk[0].hppCtn), 'Rp757.216');
  cek('LC HPP/PCS', rp(lc.produk[0].hppPcs), 'Rp126.203');
  cek('KC HPP/PCS', rp(kc.produk[0].hppPcs), 'Rp127.296');
  cek('LC kenaikan', pct(lc.kenaikan), '1,08%');
  var rk = H.hitung({ mode: 'kubikasi', kubikasi: { total: H.formatInput(h.kubikAktual), ctn: '500', bonus: '25', isi: '6', modal: '786600' } }, tarif);
  cek('mode kubikasi + bonus: LC HPP/PCS', rp(metode(rk.hasil, 'loose_cargo').hppPcs), 'Rp126.203');
  cek('mode kubikasi + bonus: invoice', rp(rk.hasil.totalInvoice), 'Rp393.300.000');
  var rg = H.hitung({ mode: 'detail', produk: [{ nama: 'X', ctn: '5', bonus: '-1', isi: '6', sumberKubik: 'referensi', refCtn: '', refM3: '1', modal: '1' }] }, tarif);
  cek('referensi kosong ditolak', rg.galat.map(function (g) { return g.pesan; }).join('|'), 'Jumlah CTN referensi wajib diisi|CTN bonus tidak boleh negatif');
  var rs = H.hitung({ mode: 'kubikasi', kubikasi: { total: '1', invoice: '393.300.000', ctn: '525', modal: '749142,857142857142857142857' } }, tarif);
  cek('tidak ada peringatan selisih bila sama setelah dibulatkan', rs.hasil.pesan.filter(function (x) { return /berbeda/.test(x); }).length, 0);
})();

/* ---------------- Asuransi diisi manual ---------------- */
bagian('Asuransi diisi manual di halaman');
(function () {
  var dasar = Object.assign({}, produkDasar, { ctn: '100' });
  var r = H.hitung({ mode: 'detail', produk: [dasar], asuransi: { persen: '0,2', flat: '' } }, tarif);
  cek('0,2% x 105,4 juta', rp(metode(r.hasil, 'loose_cargo').asuransi), 'Rp210.800');
  cek('ditandai diubah', r.hasil.asuransiDiubah, true);
  var r2 = H.hitung({ mode: 'detail', produk: [produkDasar], asuransi: { persen: '', flat: '150.000' } }, tarif);
  cek('flat diganti 150.000', rp(metode(r2.hasil, 'loose_cargo').asuransi), 'Rp150.000');
  var r3 = H.hitung({ mode: 'detail', produk: [produkDasar], asuransi: { persen: '0,15', flat: '100.000' } }, tarif);
  cek('sama dengan standar tidak ditandai', r3.hasil.asuransiDiubah, false);
  cek('kosong = standar', rp(metode(H.hitung({ mode: 'detail', produk: [produkDasar], asuransi: { persen: '', flat: '' } }, tarif).hasil, 'loose_cargo').total), 'Rp1.320.310');
  cek('persen > 100 ditolak', H.hitung({ mode: 'detail', produk: [produkDasar], asuransi: { persen: '150' } }, tarif).galat[0].pesan, 'Persen asuransi tidak boleh lebih dari 100');
  cek('persen huruf ditolak', H.hitung({ mode: 'kubikasi', kubikasi: { total: '1' }, asuransi: { persen: 'x' } }, tarif).galat[0].field, 'as-persen');
})();

console.log('\n' + lulus + ' lulus, ' + gagal.length + ' gagal.');
process.exit(gagal.length ? 1 : 0);
