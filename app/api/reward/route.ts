import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import { connection, errorMessage, getMerchantKeypair } from "@/lib/solana";

export const runtime = "nodejs";

const RUPIAH_PER_SOL = 10_000_000;
const MAX_REWARD_LAMPORTS = LAMPORTS_PER_SOL / 10;

export async function POST(request: Request) {
  try {
    const expectedKey = process.env.POS_ACCESS_KEY;
    const providedKey = request.headers.get("x-pos-access-key") ?? "";
    if (!expectedKey) return NextResponse.json({ error: "POS_ACCESS_KEY belum dikonfigurasi." }, { status: 503 });
    const providedBytes = Buffer.from(providedKey);
    const expectedBytes = Buffer.from(expectedKey);
    if (providedBytes.length !== expectedBytes.length || !timingSafeEqual(providedBytes, expectedBytes)) {
      return NextResponse.json({ error: "Kunci akses kasir tidak valid." }, { status: 401 });
    }

    const body: unknown = await request.json();
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Isi permintaan tidak valid." }, { status: 400 });
    }
    const { walletAddress, spendRupiah } = body as { walletAddress?: unknown; spendRupiah?: unknown };
    if (typeof walletAddress !== "string" || typeof spendRupiah !== "number"
      || !Number.isSafeInteger(spendRupiah) || spendRupiah < 1_000
      || spendRupiah > RUPIAH_PER_SOL / 10) {
      return NextResponse.json({ error: "Alamat wallet atau nominal belanja tidak valid (Rp1.000–Rp1.000.000)." }, { status: 400 });
    }

    const recipient = new PublicKey(walletAddress);
    const merchant = getMerchantKeypair();
    if (recipient.equals(merchant.publicKey)) {
      return NextResponse.json({ error: "Wallet pelanggan tidak boleh sama dengan wallet merchant." }, { status: 400 });
    }

    const lamports = Math.floor(spendRupiah * LAMPORTS_PER_SOL / RUPIAH_PER_SOL);
    if (lamports <= 0 || lamports > MAX_REWARD_LAMPORTS) {
      return NextResponse.json({ error: "Jumlah reward berada di luar batas yang diizinkan." }, { status: 400 });
    }
    const transaction = new Transaction().add(SystemProgram.transfer({
      fromPubkey: merchant.publicKey,
      toPubkey: recipient,
      lamports,
    }));
    transaction.feePayer = merchant.publicKey;
    const blockhash = await connection.getLatestBlockhash("confirmed");
    transaction.recentBlockhash = blockhash.blockhash;
    transaction.sign(merchant);
    const signature = await connection.sendRawTransaction(transaction.serialize());
    const confirmation = await connection.confirmTransaction({ signature, ...blockhash }, "confirmed");
    if (confirmation.value.err) throw new Error("Transaksi reward SOL gagal dikonfirmasi.");
    return NextResponse.json({
      signature,
      lamports,
      solAmount: lamports / LAMPORTS_PER_SOL,
      explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet`,
    });
  } catch (error) {
    const message = errorMessage(error);
    const status = message.includes("Invalid public key") ? 400 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
