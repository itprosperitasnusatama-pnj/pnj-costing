# PNJ Costing — Kalkulator Ongkir & HPP

Web statis untuk bagian Purchasing dan Accounting PT Prosperitas Nusatama Jaya:
menghitung ongkos pengiriman dan HPP akhir (*landed cost*) barang, lalu
membandingkan **Kapal Cepat** dan **Loose Cargo**.

Online: https://itprosperitasnusatama-pnj.github.io/pnj-costing/

Dibangun dari *Spesifikasi Kalkulator Ongkir HPP PNJ*. Tidak butuh server:
cukup GitHub Pages (atau buka lewat web server apa pun).

## Fitur

- **Detail produk**: jumlah CTN, isi per CTN, ukuran karton, modal per CTN.
  Bisa satu atau **banyak produk** dalam satu pengiriman; biaya dokumen dan
  asuransi dialokasikan menurut kubikasi atau nilai invoice (bisa dipilih).
- **CTN bonus (gratis)**, mis. promo beli 20 gratis 1: ikut dikirim dan dihitung
  kubikasinya, tidak ikut nilai invoice. HPP memakai modal efektif
  = (modal per CTN × CTN dibeli) ÷ (CTN dibeli + CTN bonus).
- Kubikasi dari **ukuran karton** atau dari **data invoice sebelumnya**
  (mis. 315 CTN = 2,95 m³, lalu diskalakan ke jumlah CTN yang dikirim).
- **Total kubikasi saja**: ongkos dan dokumen langsung dihitung; asuransi
  muncul jika nilai invoice diisi; HPP muncul jika jumlah CTN, isi per CTN dan
  modal per CTN diisi. Halaman menyebut data apa yang masih kurang.
- Input angka format Indonesia (`1.054.000`, `29,5`) maupun biasa (`1054000`, `29.5`).
- **Asuransi bisa diisi di halaman** (persen dan nominal di bawah batas). Kosong = tarif standar dari `tarif.json`; hasil diberi catatan jika berbeda dari standar.
- Opsi **pembulatan kubikasi ke atas** (kelipatan dan/atau minimal m³).
- **Ekspor Excel**, **PDF / cetak** (A4), dan **riwayat simulasi** (disimpan di browser).
- Perhitungan memakai `decimal.js`; pembulatan hanya saat ditampilkan
  (Rupiah terdekat, persen 2 desimal, kubikasi 4 desimal).

## Mengubah tarif

Semua tarif ada di [`tarif.json`](tarif.json), bukan di kode:

| Kunci | Arti |
| --- | --- |
| `metode.<kode>.tarif_per_m3` | Ongkos per m³ |
| `metode.<kode>.biaya_dokumen` | Pengurusan BL, BC dan Manifest |
| `asuransi.persen` | 0.0015 = 0,15% |
| `asuransi.batas_invoice` | Batas invoice (Rp100.000.000) |
| `asuransi.biaya_flat_di_bawah_batas` | Rp100.000 |
| `asuransi.mode` | `flat_di_bawah_batas` (default, sesuai spesifikasi) atau `minimum` = max(0,15% × invoice, Rp100.000) |
| `berlaku_mulai` | Tanggal tarif berlaku (tampil di halaman) |
| `riwayat` | Catatan setiap perubahan tarif |

Setelah mengubah, tambahkan baris di `riwayat`, lalu jalankan uji.

## Uji

```bash
node tes/uji.js            # ringkas
node tes/uji.js --verbose  # setiap pengecekan
```

Uji mencakup semua data uji di spesifikasi (kasus 1–3 dan kasus validasi),
kasus nyata Ovomaltine (500 CTN; 500 + 25 bonus dengan kubikasi dari invoice),
parsing angka, aturan asuransi, pembulatan kubikasi, dan banyak produk.

## Struktur

| File | Isi |
| --- | --- |
| `index.html` | Halaman dan gaya |
| `hitung.js` | Mesin perhitungan (tanpa DOM, dipakai juga oleh uji) |
| `app.js` | Form, tabel hasil, riwayat, Excel, cetak |
| `tarif.json` | Konfigurasi tarif |
| `vendor/` | `decimal.js` 10.6.0, `exceljs` (dimuat saat ekspor) |
| `tes/uji.js` | Uji perhitungan |
