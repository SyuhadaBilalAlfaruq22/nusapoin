import { Connection, Keypair } from "@solana/web3.js";

export const SOLANA_RPC_URL = "https://api.devnet.solana.com";
export const connection = new Connection(SOLANA_RPC_URL, "confirmed");

export function getMerchantKeypair() {
  const encoded = process.env.MERCHANT_SECRET_KEY;
  if (!encoded) throw new Error("MERCHANT_SECRET_KEY belum diatur. Jalankan npm run setup-merchant.");
  let secret: number[];
  try {
    secret = JSON.parse(encoded) as number[];
  } catch {
    throw new Error("MERCHANT_SECRET_KEY di .env.local tidak valid.");
  }
  if (!Array.isArray(secret) || secret.length !== 64 || secret.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    throw new Error("MERCHANT_SECRET_KEY harus berupa array 64 byte.");
  }
  return Keypair.fromSecretKey(Uint8Array.from(secret));
}

export function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : "Terjadi kesalahan yang tidak diketahui.";
}
