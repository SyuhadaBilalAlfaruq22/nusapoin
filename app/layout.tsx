import type { Metadata } from "next";
import "./globals.css";
import "@solana/wallet-adapter-react-ui/styles.css";
import { AppProviders } from "@/components/app-providers";

export const metadata: Metadata = {
  title: "NusaPoin — Satu poin, banyak cerita",
  description: "Loyalitas UMKM lintas merchant dengan transfer SOL native di Solana Devnet.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="id">
      <body>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
