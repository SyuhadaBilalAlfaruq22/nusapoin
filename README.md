# NusaPoin

Platform loyalitas lintas UMKM di Solana Devnet. Reward dan redeem menggunakan transfer SOL native; tidak ada SPL Token, mint poin, maupun ATA.

## Menjalankan

1. Gunakan Node.js 20 atau lebih baru.
2. `npm install`
3. `npm run setup-merchant` untuk menyiapkan wallet merchant, `POS_ACCESS_KEY`, dan meminta airdrop 2 SOL Devnet bila saldo merchant kurang dari 0,5 SOL.
4. `npm run dev`, lalu buka http://localhost:3000 dan hubungkan Phantom ke **Devnet**.

Setup menyimpan private key merchant ke `.env.local`; jangan membagikan atau commit file tersebut. Masukkan nilai `POS_ACCESS_KEY` di layar kasir untuk mengotorisasi reward. Reward konversi Rp10.000.000 = 1 SOL, sehingga belanja Rp100.000 memberi 0,01 SOL. Untuk demo, reward dibatasi Rp1.000.000 (0,1 SOL) per transaksi.

## Transaksi

- Kasir mengirim SOL native dari merchant ke wallet pelanggan melalui endpoint `/api/reward`, dengan `SystemProgram.transfer`.
- Redeem ditandatangani langsung pelanggan melalui Phantom dan mengirim SOL native ke treasury merchant. Pelanggan membayar biaya jaringan Devnet.
- `/api/verify-voucher` memverifikasi transaksi sukses yang berisi transfer `SystemProgram` ke treasury dengan jumlah salah satu promo katalog.
- Saldo dan riwayat berasal langsung dari wallet native pelanggan melalui RPC Solana Devnet.

API reward memakai kunci kasir dan ditujukan untuk Devnet/demo. Sebelum deployment publik, tambahkan autentikasi/otorisasi kasir, pembatasan laju, pemantauan saldo merchant, dan proteksi penyalahgunaan.

## Konfigurasi

`npm run setup-merchant` mengisi `MERCHANT_SECRET_KEY`, `NEXT_PUBLIC_MERCHANT_WALLET`, dan `POS_ACCESS_KEY` di `.env.local`. Jika RPC faucet Devnet menolak airdrop, minta SOL untuk alamat merchant yang dicetak skrip di https://faucet.solana.com, lalu jalankan ulang.
