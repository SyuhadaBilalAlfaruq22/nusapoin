import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  transpilePackages: ["@solana/wallet-adapter-phantom"],
};

export default nextConfig;
