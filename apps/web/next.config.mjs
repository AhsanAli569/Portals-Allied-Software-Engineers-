/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  transpilePackages: ["@portals/shared"],
  // Phase 7: ship a self-contained server bundle for the production Docker image.
  output: "standalone",
  poweredByHeader: false,
  experimental: {
    typedRoutes: false,
  },
  webpack(config) {
    // Resolve NodeNext-style ".js" imports inside the TS source of @portals/shared.
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias || {}),
      ".js": [".ts", ".tsx", ".js"],
    };
    return config;
  },
  async headers() {
    // Sensible defaults — full CSP is set per-route where needed. Frame-ancestors
    // is locked down to prevent clickjacking of the portal pages.
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },
};
export default nextConfig;
