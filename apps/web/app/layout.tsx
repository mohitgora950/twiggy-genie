import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/figtree';
import './globals.css';

export const metadata: Metadata = {
  title: 'Twiggy Genie',
  description: 'Order food by chatting with Genie.',
  // Makes the address of the link picture (opengraph-image.png) complete.
  metadataBase: new URL('https://twiggy-genie-lyart.vercel.app'),
  openGraph: {
    title: 'Twiggy Genie',
    description: 'Order food by chatting with Genie.',
    siteName: 'Twiggy Genie',
    type: 'website',
  },
  twitter: { card: 'summary_large_image' },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
