import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";

const sans = Plus_Jakarta_Sans({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: "Programs reference",
  description: "An example Next.js client for the Narro Programs API.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className={sans.variable} style={{ fontFamily: "var(--font-sans), Plus Jakarta Sans, sans-serif" }}>
        {children}
      </body>
    </html>
  );
}
