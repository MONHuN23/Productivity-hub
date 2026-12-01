import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Stop `next dev` from auto-editing AGENTS.md (Next.js 16.4 default is true).
  agentRules: false,
  experimental: {
    // src/proxy.ts runs on /api/* too, and the proxy buffers request bodies only up to this
    // size (default 10 MB), silently truncating the rest. A 10 MB document upload plus the
    // multipart overhead and the /apply JSON payload must fit. Keep equal to
    // MAX_REQUEST_BYTES in src/lib/documents/schemas.ts.
    proxyClientMaxBodySize: 24 * 1024 * 1024,
  },
};

export default nextConfig;
