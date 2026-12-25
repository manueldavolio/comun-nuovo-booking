import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Campi Aperti · Comun Nuovo",
  description: "Centro Sportivo Comun Nuovo",
  icons: {
    icon: "/logo.png",
    apple: "/logo.png",
    shortcut: "/logo.png",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="it">
      <body>{children}</body>
    </html>
  );
}
