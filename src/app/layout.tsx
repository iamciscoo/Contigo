import type { Metadata, Viewport } from "next";
import Script from "next/script";
import "./globals.css";

const rawSiteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
const SITE_URL =
  rawSiteUrl && /^https?:\/\//i.test(rawSiteUrl)
    ? rawSiteUrl
    : "https://watchcontigo.online";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  applicationName: "Contigo",
  title: "Contigo | Watch Movies & Series Together in Sync",
  description:
    "Stream movies and series together in real-time sync with two or more friends.",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
    other: [
      {
        rel: "mask-icon",
        url: "/safari-pinned-tab.svg",
        color: "#FF5C93",
      },
    ],
  },
  appleWebApp: {
    capable: true,
    title: "Contigo",
    statusBarStyle: "black-translucent",
  },
  openGraph: {
    type: "website",
    siteName: "Contigo",
    title: "Contigo | Watch Movies & Series Together in Sync",
    description:
      "Stream movies and series together in real-time sync with two or more friends.",
    images: [
      {
        url: "/og-image.jpg",
        width: 1200,
        height: 630,
        alt: "Contigo - Watch Movies & Series Together in Sync",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Contigo | Watch Movies & Series Together in Sync",
    description:
      "Stream movies and series together in real-time sync with two or more friends.",
    images: ["/og-image.jpg"],
  },
  other: {
    "msapplication-TileColor": "#0b0912",
    "msapplication-TileImage": "/icon-192.png",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0912",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link rel="preconnect" href="https://image.tmdb.org" />
        <link rel="preconnect" href="https://embed.beamcube.top" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600&family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap"
        />
      </head>
      <body className="font-sans antialiased bg-[#0b0912] text-[#f6f6fa] selection:bg-[#FF5C93]/30 selection:text-white">
        {children}
        {process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID?.trim() ? (
          <>
            <Script
              src={process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim() || "/u/script.js"}
              data-website-id={process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID.trim()}
              strategy="afterInteractive"
            />
            <Script
              src={(process.env.NEXT_PUBLIC_UMAMI_SCRIPT_URL?.trim() || "/u/script.js").replace(
                /\/[^/]+$/,
                "/recorder.js",
              )}
              data-website-id={process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID.trim()}
              strategy="lazyOnload"
            />
          </>
        ) : null}
      </body>
    </html>
  );
}
