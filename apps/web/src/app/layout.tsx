import "./globals.css";
export const metadata = { title: "InfraMesh | Cloud management" };
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh bg-background font-sans text-sm text-foreground antialiased">
        {children}
      </body>
    </html>
  );
}
