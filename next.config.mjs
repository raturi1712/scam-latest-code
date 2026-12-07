import { legacyRedirects } from "./lib/seo/legacy-redirects.js";

/** @type {import('next').NextConfig} */
const nextConfig = {
  /* config options here */
  cacheComponents: true,
  // Trailing slashes are removed by proxy.js instead, so old URLs such as /some-old-post/ match their
  // legacy redirect below directly and reach their new page in one redirect rather than two.
  skipTrailingSlashRedirect: true,
  // The site is public only: no accounts, dashboard or saved history. Old links land on the scanner.
  async redirects() {
    return [
      ...["/login", "/register", "/forgot-password", "/dashboard", "/history", "/profile", "/settings", "/scan", "/scans/:path*"].map(
        (source) => ({ source, destination: "/check", permanent: false }),
      ),
      // Pages of the previous site that search engines still list (see lib/seo/legacy-redirects.js).
      ...legacyRedirects(),
    ];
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
