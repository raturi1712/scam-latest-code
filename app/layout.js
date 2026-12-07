import { Inter } from "next/font/google";
import "@fontsource/space-grotesk/latin-500.css";
import "@fontsource/space-grotesk/latin-600.css";
import "@fontsource/space-grotesk/latin-700.css";
import "@fontsource/space-mono/latin-400.css";
import "@fontsource/space-mono/latin-700.css";
import "./globals.css";
import { Providers } from "@/components/layout/Providers";
import { THEME_SCRIPT } from "@/components/layout/theme";
import { SITE_NAME, SITE_URL } from "@/lib/site";

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} | Know if a website is safe before you trust it`,
    template: `%s | ${SITE_NAME}`,
  },
  description: `${SITE_NAME} checks any link before you sign in or pay. It looks at domain age, SSL, DNS, redirects, look-alike domains and scam reports, then tells you in plain words whether the site is safe.`,
  applicationName: SITE_NAME,
  publisher: SITE_NAME,
  creator: SITE_NAME,
  keywords: ["scam checker", "is this website safe", "phishing link checker", "fake website check", "website reputation", SITE_NAME],
  robots: { index: true, follow: true },
  // Site ownership tags for Google Search Console and Bing Webmaster Tools (HTML tag method). Unset: nothing is added.
  verification: {
    ...(process.env.GOOGLE_SITE_VERIFICATION ? { google: process.env.GOOGLE_SITE_VERIFICATION } : {}),
    ...(process.env.BING_SITE_VERIFICATION ? { other: { "msvalidate.01": process.env.BING_SITE_VERIFICATION } } : {}),
  },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    locale: "en_US",
    title: `${SITE_NAME} | Know if a website is safe before you trust it`,
    description: `Paste any link and ${SITE_NAME} explains, in plain words, whether it is safe to sign in or pay.`,
  },
  twitter: {
    card: "summary",
    title: `${SITE_NAME} | Know if a website is safe before you trust it`,
    description: `Paste any link and ${SITE_NAME} explains, in plain words, whether it is safe to sign in or pay.`,
  },
};

export const viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8fafc" },
    { media: "(prefers-color-scheme: dark)", color: "#0b1120" },
  ],
};

export default function RootLayout({ children }) {
  return (
    // The inline script sets data-theme before the first paint, so <html> differs from the server render.
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body className="antialiased" suppressHydrationWarning>
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
        >
          Skip to content
        </a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
