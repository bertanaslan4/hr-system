import type { Metadata } from 'next';
import '../styles/theme.css';
import '../styles/app-overrides.css';

export const metadata: Metadata = {
  title: 'Saha İK',
  description: 'Saha ve ofis ekipleri için İK yönetimi',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html lang="tr" data-bs-theme="light">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=Instrument+Sans:ital,wght@0,400..700;1,400..700&display=swap"
        />
        <link rel="stylesheet" href="/theme/fontawesome/css/all.min.css" />
      </head>
      <body>{children}</body>
    </html>
  );
}
