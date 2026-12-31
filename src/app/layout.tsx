import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-jakarta",
  weight: ["400", "500", "600", "700", "800"],
  display: "swap",
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains",
  weight: ["400", "500", "600"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "Contigo — Watch Movies & Series Together in Sync",
  description:
    "Stream movies and series together in tight real-time sync with two or more friends.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${jetbrains.variable} dark`}
    >
      <body className="font-sans antialiased bg-[#091016] text-[#edf4f7] selection:bg-[#2bf0e3]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
