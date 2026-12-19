import type { NextConfig } from "next";

// Allow optimized images from the configured Supabase Storage project only.
const remotePatterns: URL[] = [];
if (process.env.NEXT_PUBLIC_SUPABASE_URL) {
  try {
    remotePatterns.push(new URL("/storage/v1/object/public/**", process.env.NEXT_PUBLIC_SUPABASE_URL));
  } catch {
    // Invalid URL: storage images fall back to unoptimized rendering.
  }
}

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  // Cache Components is intentionally off: almost every page depends on the
  // signed-in user or live availability, so request-time rendering is the
  // correct default and keeps data fresh without manual cache tagging.
  cacheComponents: false,
  poweredByHeader: false,
  images: { remotePatterns },
  experimental: {
    serverActions: { bodySizeLimit: "6mb" },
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
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default nextConfig;
