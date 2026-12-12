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
  // With cacheComponents, generateMetadata output is streamed into <body> for any user agent not in this
  // list. Setting it replaces Next.js's default list (node_modules/next/dist/shared/lib/router/utils/html-bots.js),
  // so that list is copied here and Googlebot is added: its plain "Googlebot/2.1" UA is not matched by the
  // default, which left the title, canonical and robots tags outside <head> for Google.
  htmlLimitedBots:
    /Googlebot|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|googleweblight/i,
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
