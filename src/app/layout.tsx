import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import AntdProvider from "@/components/AntdProvider";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin", "vietnamese"],
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-jetbrains-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "aCloud MSS Banking",
  description:
    "Ngân hàng nội bộ aCloud MSS Banking — Chuyển khoản nhanh, mã QR, rút/nạp tiền mặt PNG và thông báo Microsoft Teams.",
};

// Apply theme class before first paint to prevent flash of wrong theme (FOUC)
const THEME_INIT_SCRIPT = `(function(){try{var m=localStorage.getItem('acloud_theme')||'system';var d=m==='dark'||(m==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){document.documentElement.classList.add('dark');}else{document.documentElement.classList.remove('dark');}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrainsMono.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full font-sans">
        <AntdProvider>{children}</AntdProvider>
      </body>
    </html>
  );
}
