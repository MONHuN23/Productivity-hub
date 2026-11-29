import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Stop `next dev` from auto-editing AGENTS.md (Next.js 16.4 default is true).
  agentRules: false,
};

export default nextConfig;
