import { NextResponse } from "next/server";
import { SystemProgram } from "@solana/web3.js";
import { connection, errorMessage, getMerchantKeypair } from "@/lib/solana";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const signature = body && typeof body === "object" ? (body as { signature?: unknown }).signature : undefined;
    if (typeof signature !== "string" || signature.length < 80 || signature.length > 100) {
      return NextResponse.json({ error: "Signature transaksi tidak valid." }, { status: 400 });
    }
    const merchant = getMerchantKeypair();
    const parsed = await connection.getParsedTransaction(signature, { commitment: "confirmed", maxSupportedTransactionVersion: 0 });
    if (!parsed) return NextResponse.json({ error: "Transaksi belum ditemukan atau belum terkonfirmasi." }, { status: 404 });
    if (parsed.meta?.err) return NextResponse.json({ error: "Transaksi gagal di blockchain." }, { status: 422 });

    const eligibleRedeemLamports = new Set([4_000_000, 5_000_000, 7_500_000]);
    const validRedeem = parsed.transaction.message.instructions.some((instruction) => {
      if (!("parsed" in instruction) || !("programId" in instruction)) return false;
      if (!instruction.programId.equals(SystemProgram.programId)) return false;
      const parsedInstruction = instruction as {
        parsed?: { type?: string; info?: { source?: string; destination?: string; lamports?: number } };
      };
      const info = parsedInstruction.parsed?.info;
      if (parsedInstruction.parsed?.type !== "transfer" || !info?.source
        || info.source === merchant.publicKey.toBase58()
        || info.destination !== merchant.publicKey.toBase58()
        || !Number.isSafeInteger(info.lamports)
        || !eligibleRedeemLamports.has(info.lamports ?? 0)) return false;
      const sourceIndex = parsed.transaction.message.accountKeys.findIndex((key) => key.pubkey.toBase58() === info.source);
      const destinationIndex = parsed.transaction.message.accountKeys.findIndex((key) => key.pubkey.toBase58() === merchant.publicKey.toBase58());
      if (sourceIndex < 0 || destinationIndex < 0) return false;
      const before = parsed.meta?.preBalances[destinationIndex];
      const after = parsed.meta?.postBalances[destinationIndex];
      return before !== undefined && after !== undefined && after - before === info.lamports;
    });
    if (!validRedeem) return NextResponse.json({ error: "Transaksi bukan redeem SOL yang valid ke treasury merchant." }, { status: 422 });
    return NextResponse.json({ valid: true, signature, slot: parsed.slot, explorerUrl: `https://explorer.solana.com/tx/${signature}?cluster=devnet` });
  } catch (error) {
    return NextResponse.json({ error: errorMessage(error) }, { status: 500 });
  }
}
