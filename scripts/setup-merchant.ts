import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Connection, Keypair } from "@solana/web3.js";

const connection = new Connection("https://api.devnet.solana.com", "confirmed");
const envPath = path.resolve(process.cwd(), ".env.local");

async function loadEnv(): Promise<Record<string, string>> {
  try {
    const content = await readFile(envPath, "utf8");
    return Object.fromEntries(
      content.split(/\r?\n/).flatMap((line) => {
        const match = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*?)\s*$/);
        return match ? [[match[1], match[2]]] : [];
      }),
    );
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
    throw error;
  }
}

async function updateEnv(update: (content: string) => string) {
  let content = "";
  try {
    content = await readFile(envPath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  await mkdir(path.dirname(envPath), { recursive: true });
  await writeFile(envPath, update(content), { encoding: "utf8", mode: 0o600 });
}

async function writeEnvValue(key: string, value: string) {
  await updateEnv((content) => {
    const line = `${key}=${value.replace(/\r?\n/g, "")}`;
    const pattern = new RegExp(`^${key}=.*$`, "m");
    if (pattern.test(content)) return content.replace(pattern, line);
    return `${content}${content && !content.endsWith("\n") ? "\n" : ""}${line}\n`;
  });
}

async function main() {
  const env = await loadEnv();
  let merchant: Keypair;
  if (env.MERCHANT_SECRET_KEY) {
    const secret = JSON.parse(env.MERCHANT_SECRET_KEY) as number[];
    if (!Array.isArray(secret) || secret.length !== 64) {
      throw new Error("MERCHANT_SECRET_KEY di .env.local tidak valid.");
    }
    merchant = Keypair.fromSecretKey(Uint8Array.from(secret));
  } else {
    merchant = Keypair.generate();
    await writeEnvValue("MERCHANT_SECRET_KEY", JSON.stringify(Array.from(merchant.secretKey)));
  }

  await writeEnvValue("NEXT_PUBLIC_MERCHANT_WALLET", merchant.publicKey.toBase58());
  if (!env.POS_ACCESS_KEY) await writeEnvValue("POS_ACCESS_KEY", randomBytes(32).toString("hex"));

  console.log(`Wallet merchant: ${merchant.publicKey.toBase58()}`);
  const balance = await connection.getBalance(merchant.publicKey, "confirmed");
  if (balance >= 500_000_000) {
    console.log(`Saldo merchant: ${(balance / 1e9).toFixed(3)} SOL Devnet.`);
  } else {
    console.log("Meminta airdrop 2 SOL Devnet untuk saldo reward dan biaya transaksi...");
    let signature: string;
    try {
      signature = await connection.requestAirdrop(merchant.publicKey, 2_000_000_000);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (message.includes("faucet is closed")) {
        throw new Error(`Faucet RPC Devnet sedang ditutup. Minta SOL Devnet untuk wallet ${merchant.publicKey.toBase58()} di https://faucet.solana.com, lalu jalankan ulang npm run setup-merchant.`);
      }
      throw error;
    }
    const blockhash = await connection.getLatestBlockhash("confirmed");
    const confirmation = await connection.confirmTransaction({ signature, ...blockhash }, "confirmed");
    if (confirmation.value.err) throw new Error("Airdrop Devnet gagal dikonfirmasi.");
    console.log(`Airdrop terkonfirmasi: https://explorer.solana.com/tx/${signature}?cluster=devnet`);
  }

  console.log("Konfigurasi native SOL merchant tersimpan di .env.local.");
  console.log("Jangan membagikan MERCHANT_SECRET_KEY atau POS_ACCESS_KEY.");
}

main().catch((error: unknown) => {
  console.error("Setup merchant gagal:", error);
  process.exitCode = 1;
});
