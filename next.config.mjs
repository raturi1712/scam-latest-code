/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  cacheComponents: true,
  // The site is public only: no accounts, dashboard or saved history. Old links land on the scanner.
  async redirects() {
    return ["/login", "/register", "/forgot-password", "/dashboard", "/history", "/profile", "/settings", "/scan", "/scans/:path*"].map(
      (source) => ({ source, destination: "/check", permanent: false }),
    );
  },
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
