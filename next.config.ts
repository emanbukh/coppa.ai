import type { NextConfig } from "next";

// Cache Components is intentionally disabled for the foundation phase.
// Nearly every route is tenant- and session-scoped, so prerendered shells add
// complexity without benefit yet. See docs/DECISIONS.md (ADR-004).
const nextConfig: NextConfig = {
  output: "standalone",
  poweredByHeader: false,
  serverExternalPackages: ["bullmq", "ioredis", "exceljs", "unpdf", "mammoth", "pdfkit", "docxtemplater", "pizzip"],
  experimental: {
    // Knowledge uploads are up to 10 MB plus multipart overhead; the proxy buffers request bodies.
    proxyClientMaxBodySize: "11mb",
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};

export default nextConfig;
