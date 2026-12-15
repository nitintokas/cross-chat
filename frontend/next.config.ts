import type { NextConfig } from "next";

const apiUrl = process.env.API_URL ?? "http://localhost:8000";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The end-to-end web server builds into its own folder, so two dev servers never share `.next`.
  distDir: process.env.NEXT_DIST_DIR ?? ".next",
  // The browser talks to /api on the web origin, so the HttpOnly session cookie stays same-origin.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${apiUrl}/api/:path*` }];
  },
};

export default nextConfig;
