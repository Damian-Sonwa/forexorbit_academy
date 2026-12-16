/**
 * Custom Document
 * Adds DOCTYPE and proper HTML structure
 */

import { Html, Head, Main, NextScript } from 'next/document';

export default function Document() {
  return (
    <Html lang="en">
      <Head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
        {/*
          Favicons (docs/audits/FOREXORBIT_GOOGLE_FAVICON_AUDIT.md). Google Search needs a square icon
          whose size is a multiple of 48px, declared as an icon link. One set only: the brand orbit mark
          on its dark tile, generated from the existing brand assets. /favicon.ico covers clients that
          ask for it without reading the page.
        */}
        <link rel="icon" href="/favicon.ico" sizes="16x16 32x32 48x48" />
        <link rel="icon" type="image/png" sizes="48x48" href="/favicon-48.png" />
        <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96.png" />
        <link rel="icon" type="image/png" sizes="192x192" href="/favicon-192.png" />
        <link rel="manifest" href="/manifest.json" />
        {/*
          Fonts are served from this site (styles/fonts.css, public/fonts), never from Google Fonts,
          so no third party receives a visitor's IP address to draw text. The two files almost every
          page needs first are preloaded; display=swap keeps text visible meanwhile.
        */}
        <link rel="preload" href="/fonts/inter-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="preload" href="/fonts/poppins-600-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />
        <meta name="theme-color" content="#F6F1E8" />
        {/* Light is the default; dark only when the visitor chose it (saved by the theme toggle). Runs before paint. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var dark=localStorage.getItem('theme')==='dark';var root=document.documentElement;root.classList.toggle('dark',dark);var meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute('content',dark?'#141517':'#F6F1E8');}catch(e){}})();`,
          }}
        />
        <meta name="application-name" content="ForexOrbit Academy" />
        <meta name="mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-capable" content="yes" />
        <meta name="apple-mobile-web-app-title" content="ForexOrbit" />
        <meta name="apple-mobile-web-app-status-bar-style" content="default" />
        <meta name="format-detection" content="telephone=no" />
      </Head>
      <body>
        <Main />
        <NextScript />
      </body>
    </Html>
  );
}

