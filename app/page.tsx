"use client";

import { useCallback, useEffect, useState } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { useWalletModal } from "@solana/wallet-adapter-react-ui";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { QRCodeSVG } from "qrcode.react";
import {
  ArrowDownLeft, ArrowUpRight, BadgeCheck, Check, ChevronRight, CircleHelp, Coffee,
  Copy, ExternalLink, Gift, Leaf, LoaderCircle, QrCode, Scissors, ShieldCheck,
  Sparkles, Store, Wallet, Wheat, X,
} from "lucide-react";

type ViewMode = "customer" | "merchant";
type Activity = { signature: string; blockTime?: number | null; err: unknown };
type RedeemResult = { signature: string; voucher: string };
type Verification = { valid: boolean; message: string; signature?: string };

const merchantAddress = process.env.NEXT_PUBLIC_MERCHANT_WALLET;
const rupiahPerSol = 10_000_000;
const promos = [
  { merchant: "Kopi Senja", offer: "Es Kopi Susu gratis", lamports: 5_000_000, type: "Kopi & cerita sore", icon: Coffee, color: "coral" },
  { merchant: "Pangkas Rapi", offer: "Potong rambut", lamports: 7_500_000, type: "Rapi, siap melangkah", icon: Scissors, color: "violet" },
  { merchant: "Roti Hangat", offer: "Paket roti cokelat", lamports: 4_000_000, type: "Hangat baru keluar oven", icon: Wheat, color: "amber" },
];

function shortAddress(address: string) {
  return `${address.slice(0, 4)}…${address.slice(-4)}`;
}

function formatSol(lamports: number) {
  return (lamports / LAMPORTS_PER_SOL).toFixed(9).replace(/\.?0+$/, "");
}

function explorer(signature: string) {
  return `https://explorer.solana.com/tx/${signature}?cluster=devnet`;
}

async function postJson<T>(url: string, data: object, accessKey?: string): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(accessKey ? { "X-POS-Access-Key": accessKey } : {}),
    },
    body: JSON.stringify(data),
  });
  const result = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(result.error ?? "Permintaan gagal.");
  return result;
}

export default function HomePage() {
  const { connection } = useConnection();
  const { publicKey, connected, disconnect, signTransaction } = useWallet();
  const { setVisible: setWalletModalVisible } = useWalletModal();
  const [mode, setMode] = useState<ViewMode>("customer");
  const [balanceLamports, setBalanceLamports] = useState<number | null>(null);
  const [activities, setActivities] = useState<Activity[]>([]);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [walletInput, setWalletInput] = useState("");
  const [posAccessKey, setPosAccessKey] = useState("");
  const [spendInput, setSpendInput] = useState("");
  const [redeem, setRedeem] = useState<RedeemResult | null>(null);
  const [verifyInput, setVerifyInput] = useState("");
  const [verifyResult, setVerifyResult] = useState<Verification | null>(null);
  const [copied, setCopied] = useState(false);
  const customerAddress = publicKey?.toBase58() ?? "";
  const currentSol = balanceLamports === null ? null : balanceLamports / LAMPORTS_PER_SOL;

  const refreshWalletData = useCallback(async () => {
    if (!publicKey) {
      setBalanceLamports(null);
      setActivities([]);
      return;
    }
    try {
      const [lamports, signatures] = await Promise.all([
        connection.getBalance(publicKey, "confirmed"),
        connection.getSignaturesForAddress(publicKey, { limit: 8 }, "confirmed"),
      ]);
      setBalanceLamports(lamports);
      setActivities(signatures);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Gagal membaca saldo SOL Devnet.");
    }
  }, [connection, publicKey]);

  useEffect(() => {
    void refreshWalletData();
    if (!publicKey) return;
    const timer = window.setInterval(() => void refreshWalletData(), 15_000);
    return () => window.clearInterval(timer);
  }, [refreshWalletData]);

  const issueReward = async () => {
    const spendRupiah = Number(spendInput);
    if (!walletInput.trim() || !Number.isSafeInteger(spendRupiah)
      || spendRupiah < 1_000 || spendRupiah > rupiahPerSol / 10) {
      setNotice("Masukkan alamat wallet pelanggan dan belanja Rp1.000–Rp1.000.000.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const result = await postJson<{ signature: string; lamports: number }>("/api/reward", {
        walletAddress: walletInput.trim(),
        spendRupiah,
      }, posAccessKey);
      setNotice(`Berhasil mengirim ${formatSol(result.lamports)} SOL. Signature: ${result.signature}`);
      setSpendInput("");
      await refreshWalletData();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Gagal mengirim reward SOL.");
    } finally {
      setBusy(false);
    }
  };

  const redeemSol = async (lamports: number) => {
    if (!publicKey || !signTransaction) {
      setNotice("Hubungkan Phantom Wallet terlebih dahulu.");
      return;
    }
    if (!merchantAddress) {
      setNotice("Treasury merchant belum dikonfigurasi. Jalankan npm run setup-merchant.");
      return;
    }
    let treasury: PublicKey;
    try {
      treasury = new PublicKey(merchantAddress);
    } catch {
      setNotice("Alamat treasury merchant tidak valid.");
      return;
    }
    setBusy(true);
    setNotice("");
    try {
      const transaction = new Transaction().add(SystemProgram.transfer({
        fromPubkey: publicKey,
        toPubkey: treasury,
        lamports,
      }));
      transaction.feePayer = publicKey;
      const blockhash = await connection.getLatestBlockhash("confirmed");
      transaction.recentBlockhash = blockhash.blockhash;
      const fee = await connection.getFeeForMessage(transaction.compileMessage(), "confirmed");
      if (fee.value === null) throw new Error("Biaya transaksi SOL tidak dapat dihitung.");
      if ((balanceLamports ?? 0) < lamports + fee.value) {
        throw new Error(`Saldo SOL tidak cukup, termasuk biaya jaringan sekitar ${formatSol(fee.value)} SOL.`);
      }

      const signed = await signTransaction(transaction);
      const signature = await connection.sendRawTransaction(signed.serialize());
      const confirmation = await connection.confirmTransaction({ signature, ...blockhash }, "confirmed");
      if (confirmation.value.err) throw new Error("Transaksi redeem SOL gagal dikonfirmasi.");
      setRedeem({ signature, voucher: `NUSA-${Math.random().toString(36).slice(2, 8).toUpperCase()}` });
      await refreshWalletData();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Transaksi redeem dibatalkan atau gagal.");
    } finally {
      setBusy(false);
    }
  };

  const verifyVoucher = async () => {
    setBusy(true);
    setVerifyResult(null);
    try {
      const result = await postJson<{ signature: string; slot: number }>("/api/verify-voucher", {
        signature: verifyInput.trim(),
      });
      setVerifyResult({
        valid: true,
        signature: result.signature,
        message: `Transfer SOL ke treasury terkonfirmasi di slot ${result.slot}.`,
      });
    } catch (error) {
      setVerifyResult({
        valid: false,
        message: error instanceof Error ? error.message : "Tidak dapat memverifikasi transaksi.",
      });
    } finally {
      setBusy(false);
    }
  };

  const copyAddress = async () => {
    if (!customerAddress) return;
    await navigator.clipboard.writeText(customerAddress);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1500);
  };

  return (
    <main className="min-h-screen pb-16">
      <div className="topline">
        <span><span className="live-dot" /> Jaringan Solana Devnet</span>
        <span className="topline-right"><ShieldCheck size={14} /> Transaksi transparan, UMKM berdaya</span>
      </div>
      <header className="site-header">
        <a className="brand" href="#" aria-label="NusaPoin beranda">
          <span className="brand-mark"><Leaf size={22} strokeWidth={2.5} /></span>
          <span>Nusa<span className="brand-accent">Poin</span><small>LOYALITAS LOKAL, MANFAAT NASIONAL</small></span>
        </a>
        <nav className="mode-tabs" aria-label="Pilih mode">
          <button className={mode === "customer" ? "mode-tab active" : "mode-tab"} onClick={() => setMode("customer")}>
            <Wallet size={16} /> Pelanggan
          </button>
          <button className={mode === "merchant" ? "mode-tab active" : "mode-tab"} onClick={() => setMode("merchant")}>
            <Store size={16} /> Kasir
          </button>
        </nav>
        <div className="header-wallet">
          {connected && publicKey && (
            <div className="wallet-status">
              <span className="live-dot" />{shortAddress(publicKey.toBase58())}
              <span className="sol-chip">{currentSol === null ? "…" : `${currentSol.toFixed(3)} SOL`}</span>
            </div>
          )}
          <button
            className="wallet-adapter-button phantom-button"
            type="button"
            onClick={() => {
              if (connected) {
                void disconnect();
              } else {
                setWalletModalVisible(true);
              }
            }}
          >
            {connected && publicKey ? shortAddress(publicKey.toBase58()) : "Hubungkan Phantom"}
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={14} /> SATU POIN, BANYAK CERITA</div>
          <h1>Belanja lokal.<br /><span>Untung bareng.</span></h1>
          <p>Satu saldo SOL untuk usaha favoritmu. Kumpulkan dari belanja, gunakan untuk menikmati pilihan lokal.</p>
          <div className="hero-proof">
            <span><BadgeCheck size={16} /> Native Solana</span>
            <span><BadgeCheck size={16} /> Terverifikasi on-chain</span>
            <span><BadgeCheck size={16} /> Dukung usaha lokal</span>
          </div>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="sun-disc" />
          <div className="art-leaf leaf-one">✳</div>
          <div className="art-leaf leaf-two">✳</div>
          <div className="floating-card card-back">
            <span>POIN PERSATUAN</span><strong>UMKM<br />Nusantara</strong><small>GROW TOGETHER</small>
          </div>
          <div className="floating-card card-front">
            <span className="tiny-brand"><Leaf size={12} /> NUSAPOIN</span>
            <strong>+0.01</strong><small>SOL REWARD</small><span className="card-glint">✦</span>
          </div>
          <div className="art-caption">Satu ekosistem, banyak kemungkinan <ArrowUpRight size={14} /></div>
        </div>
      </section>

      {mode === "customer" ? (
        <section className="content-grid">
          <div className="main-column">
            <div className="section-heading">
              <div>
                <span className="section-kicker">DOMPET SOL</span>
                <h2>Hai, Sobat Lokal 👋</h2>
                <p>Saldo SOL native di wallet Phantom kamu.</p>
              </div>
              <span className="devnet-badge"><span className="live-dot" /> Devnet</span>
            </div>
            <div className="balance-card">
              <div className="balance-top">
                <span className="balance-label"><span className="coin-icon">◎</span> SALDO NATIVE SOL</span>
                <span className="onchain-pill"><span /> ON-CHAIN</span>
              </div>
              <div className="balance-amount">{balanceLamports === null ? "—" : formatSol(balanceLamports)} <span>SOL</span></div>
              <div className="balance-bottom">
                <span>Saldo langsung dari wallet Phantom</span>
                <span className="balance-network"><span className="live-dot" /> Saldo live di Solana</span>
              </div>
              <div className="balance-watermark">◎</div>
            </div>
            <div className="promo-heading">
              <div><span className="section-kicker">TEMUKAN YANG LOKAL</span><h2>Tukar SOL, nikmati pilihan</h2></div>
              <span className="promo-count">03 MITRA</span>
            </div>
            <div className="promo-list">
              {promos.map((promo) => {
                const Icon = promo.icon;
                const enough = (balanceLamports ?? 0) >= promo.lamports + 5_000;
                return (
                  <article className="promo-card" key={promo.merchant}>
                    <div className={`promo-icon ${promo.color}`}><Icon size={22} /></div>
                    <div className="promo-info">
                      <span>{promo.type}</span><h3>{promo.merchant}</h3><p>{promo.offer}</p>
                    </div>
                    <div className="promo-action">
                      <strong><span>✦</span> {formatSol(promo.lamports)} SOL</strong>
                      <button disabled={busy || !connected || !enough} onClick={() => void redeemSol(promo.lamports)}>
                        {busy && <LoaderCircle className="spin" size={14} />} Tukar <ChevronRight size={15} />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
            <div className="history-card">
              <div className="history-heading">
                <div><span className="section-kicker">JEJAK ON-CHAIN</span><h2>Aktivitas terbaru</h2></div>
                <a href={customerAddress ? `https://explorer.solana.com/address/${customerAddress}?cluster=devnet` : "https://explorer.solana.com/?cluster=devnet"} target="_blank" rel="noreferrer">
                  Lihat di Explorer <ExternalLink size={13} />
                </a>
              </div>
              {!connected ? (
                <div className="empty-history"><CircleHelp size={18} /> Hubungkan wallet untuk melihat transaksi.</div>
              ) : activities.length === 0 ? (
                <div className="empty-history">Belum ada transaksi pada wallet ini.</div>
              ) : (
                <div className="activity-list">
                  {activities.map((activity) => (
                    <a className="activity-row" key={activity.signature} href={explorer(activity.signature)} target="_blank" rel="noreferrer">
                      <span className="activity-icon"><ArrowDownLeft size={15} /></span>
                      <span>
                        <strong>Transaksi Native SOL</strong>
                        <small>{activity.blockTime ? new Date(activity.blockTime * 1000).toLocaleString("id-ID") : "Waktu tidak tersedia"}</small>
                      </span>
                      <span className={activity.err ? "activity-status failed" : "activity-status"}>
                        {activity.err ? "Gagal" : "Terkonfirmasi"}
                      </span>
                      <ExternalLink size={14} />
                    </a>
                  ))}
                </div>
              )}
            </div>
          </div>
          <aside className="side-column">
            <div className="qr-card">
              <div className="qr-heading">
                <div><span className="section-kicker">KARTU ANGGOTA</span><h2>QR wallet kamu</h2></div>
                <QrCode size={18} />
              </div>
              <p>Tunjukkan QR ini ke kasir untuk menerima reward SOL.</p>
              <div className="qr-frame">
                {connected && customerAddress ? (
                  <QRCodeSVG value={customerAddress} size={160} bgColor="#ffffff" fgColor="#153d32" level="M" />
                ) : (
                  <div className="qr-placeholder"><QrCode size={34} /><span>Hubungkan wallet untuk menampilkan QR</span></div>
                )}
              </div>
              <div className="qr-address">
                {connected ? (
                  <><span>{shortAddress(customerAddress)}</span><button aria-label="Salin alamat wallet" onClick={() => void copyAddress()}>{copied ? <Check size={15} /> : <Copy size={15} />}</button></>
                ) : <span>Wallet belum terhubung</span>}
              </div>
              <div className="qr-network"><span className="live-dot" /> Solana Devnet</div>
            </div>
            <div className="native-sol-card">
              <span className="native-sol-icon"><Sparkles size={18} /></span>
              <div>
                <strong>Bayar dengan SOL native</strong>
                <p>Redeem memindahkan SOL ke treasury dan menggunakan sedikit SOL untuk biaya jaringan.</p>
              </div>
              <span className="native-sol-badge"><span /> AKTIF</span>
            </div>
            <div className="treasury-info">
              <span>TREASURY SOL</span>
              {merchantAddress ? (
                <a href={`https://explorer.solana.com/address/${merchantAddress}?cluster=devnet`} target="_blank" rel="noreferrer">
                  {shortAddress(merchantAddress)} <ExternalLink size={12} />
                </a>
              ) : <span>Belum dikonfigurasi</span>}
            </div>
          </aside>
        </section>
      ) : (
        <section className="merchant-section">
          <div className="merchant-intro">
            <span className="section-kicker">MERCHANT POS</span>
            <h2>Kasir NusaPoin</h2>
            <p>Kirim reward SOL native dan verifikasi redeem pelanggan langsung dari Solana.</p>
            <div className="merchant-trust">
              <span><ShieldCheck size={15} /> Transfer SOL native</span>
              <span><span className="live-dot" /> Devnet aktif</span>
            </div>
          </div>
          <div className="pos-grid">
            <article className="pos-card">
              <div className="pos-card-heading">
                <span className="pos-icon green"><Gift size={19} /></span>
                <div><h3>Kirim reward belanja</h3><p>Rp100.000 belanja = 0,01 SOL</p></div>
              </div>
              <label htmlFor="pos-access-key">Kunci akses kasir</label>
              <input
                className="pos-access-input"
                id="pos-access-key"
                type="password"
                autoComplete="current-password"
                value={posAccessKey}
                onChange={(event) => setPosAccessKey(event.target.value)}
                placeholder="Masukkan POS_ACCESS_KEY dari .env.local"
              />
              <label htmlFor="customer-wallet">Alamat wallet pelanggan</label>
              <div className="input-with-button">
                <input id="customer-wallet" value={walletInput} onChange={(event) => setWalletInput(event.target.value)} placeholder="Tempel alamat wallet Solana..." />
                <button disabled={!connected} onClick={() => setWalletInput(customerAddress)}>Isi wallet terhubung</button>
              </div>
              <label htmlFor="purchase-amount">Nominal belanja (Rupiah)</label>
              <div className="money-input">
                <span>Rp</span>
                <input id="purchase-amount" inputMode="numeric" type="number" min="1000" max="1000000" step="1000" value={spendInput} onChange={(event) => setSpendInput(event.target.value)} placeholder="0" />
                <span className="points-preview">= {formatSol(Math.floor(Number(spendInput || 0) * LAMPORTS_PER_SOL / rupiahPerSol))} SOL</span>
              </div>
              <button className="primary-action" disabled={busy} onClick={() => void issueReward()}>
                {busy ? <LoaderCircle size={16} className="spin" /> : <ArrowUpRight size={16} />} Kirim reward SOL ke Phantom
              </button>
              <div className="fee-note"><ShieldCheck size={14} /> Transfer langsung dari saldo merchant ke wallet pelanggan.</div>
            </article>
            <article className="pos-card verify-card">
              <div className="pos-card-heading">
                <span className="pos-icon purple"><BadgeCheck size={19} /></span>
                <div><h3>Verifikasi voucher</h3><p>Periksa signature transfer SOL ke treasury.</p></div>
              </div>
              <label htmlFor="voucher-signature">Signature hash transaksi</label>
              <textarea id="voucher-signature" rows={3} value={verifyInput} onChange={(event) => setVerifyInput(event.target.value)} placeholder="Tempel transaction signature dari pelanggan..." />
              <button className="secondary-action" disabled={busy || !verifyInput.trim()} onClick={() => void verifyVoucher()}>
                {busy ? <LoaderCircle size={16} className="spin" /> : <ShieldCheck size={16} />} Verifikasi on-chain
              </button>
              {verifyResult && (
                <div className={verifyResult.valid ? "verify-result success" : "verify-result error"}>
                  {verifyResult.valid ? <Check size={16} /> : <X size={16} />}
                  <span>
                    {verifyResult.message}
                    {verifyResult.signature && (
                      <a href={explorer(verifyResult.signature)} target="_blank" rel="noreferrer">Buka Explorer <ExternalLink size={12} /></a>
                    )}
                  </span>
                </div>
              )}
              <div className="fee-note"><CircleHelp size={14} /> Voucher valid jika transaksi System Program berhasil ke treasury.</div>
            </article>
          </div>
          {notice && (
            <div className="notice" role="status">
              {notice}
              {notice.includes("Signature: ") && (
                <a href={explorer(notice.split("Signature: ")[1])} target="_blank" rel="noreferrer">Lihat transaksi <ExternalLink size={13} /></a>
              )}
            </div>
          )}
        </section>
      )}
      {mode === "customer" && notice && <div className="notice customer-notice" role="status">{notice}</div>}
      <footer className="footer">
        <a className="brand footer-brand" href="#"><span className="brand-mark"><Leaf size={18} /></span><span>Nusa<span className="brand-accent">Poin</span></span></a>
        <span>Memberdayakan yang dekat, satu poin dalam satu waktu.</span>
        <span className="footer-chain"><span className="live-dot" /> Powered by Solana Devnet</span>
      </footer>
      {redeem && (
        <div className="modal-backdrop" role="presentation">
          <div className="success-modal" role="dialog" aria-modal="true" aria-labelledby="redeem-title">
            <button className="modal-close" aria-label="Tutup" onClick={() => setRedeem(null)}><X size={18} /></button>
            <div className="success-mark"><Check size={28} /></div>
            <span className="section-kicker">REDEEM BERHASIL</span>
            <h2 id="redeem-title">Saatnya menikmati! 🎉</h2>
            <p>SOL native sudah terkirim ke treasury. Tunjukkan kode voucher ini ke merchant.</p>
            <div className="voucher-code">{redeem.voucher}</div>
            <a className="explorer-link" href={explorer(redeem.signature)} target="_blank" rel="noreferrer">
              Transaksi terkonfirmasi di Solana <ExternalLink size={14} />
            </a>
            <button className="primary-action modal-done" onClick={() => setRedeem(null)}>Selesai</button>
          </div>
        </div>
      )}
    </main>
  );
}
