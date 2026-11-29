import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "ProductivityHub",
  description:
    "Personal Life OS and AI-assisted Project Document Intelligence.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
