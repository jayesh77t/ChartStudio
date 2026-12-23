import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: ["mongodb"],
  experimental: { cpus: 1, optimizePackageImports: ["lucide-react"] },
};

export default nextConfig;
