const fs = require('fs');
const path = require('path');

const swSrc = path.join(__dirname, 'src', 'service-worker.js');
const swDest = path.join(__dirname, 'public', 'service-worker.js');
try {
  if (fs.existsSync(swSrc)) {
    fs.copyFileSync(swSrc, swDest);
  }
} catch (e) {
  console.warn('[ForexOrbit PWA] Could not copy service-worker.js to public:', e.message);
}

/**
 * Security headers on every response. The Content-Security-Policy is enforced and strict (no inline
 * or eval script; lib/csp.js, pentest F-08, 2026-12-19); it is added by cspHeaderRules below so that
 * public ad pages can get their own rule when an ad provider is configured.
 */
const { cspHeaderRules } = require('./lib/csp');

const SECURITY_HEADERS = [
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
  { key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), browsing-topics=()' },
];

const { noindexHeaderRules } = require('./lib/seo');

const PAGE_CACHE_CONTROL = 'private, no-cache, no-store, must-revalidate';

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // Phase 15: do not advertise the framework and version in every response.
  poweredByHeader: false,
  transpilePackages: ['react-quill-new', 'quill'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'res.cloudinary.com',
        pathname: '/**',
      },
    ],
  },
  // MONGO_URI and JWT_SECRET are read from the process environment at runtime
  // (server.js, db/mongoClient.ts, lib/jwt.ts). They must not be listed under
  // `env`: that option inlines values into build output. MONGODB_URI is accepted
  // as an alias by those server readers.
  // The browser calls the API and Socket.IO on its own origin (relative URLs);
  // no NEXT_PUBLIC_ variable selects a backend host.
  // AI_API_KEY stays server-only.
  // Agora readiness is determined by the token API response.
  // /contact is the address people guess; the contact page lives at /support.
  async redirects() {
    return [{ source: '/contact', destination: '/support', permanent: true }];
  },
  // Phase 15: /robots.txt and /sitemap.xml are generated (pages/api/seo/[file].ts); so are /llms.txt and
  // the IndexNow key file /indexnow-key.txt (December 2026).
  async rewrites() {
    return [
      { source: '/robots.txt', destination: '/api/seo/robots' },
      { source: '/sitemap.xml', destination: '/api/seo/sitemap' },
      { source: '/llms.txt', destination: '/api/seo/llms' },
      { source: '/indexnow-key.txt', destination: '/api/seo/indexnow-key' },
    ];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: SECURITY_HEADERS,
      },
      // Enforced CSP on every path; ad-page fallback after it, only when ads are configured (lib/csp.js).
      ...cspHeaderRules(),
      // Phase 15: private areas are never indexed, even when a link to them leaks (lib/seo.js).
      ...noindexHeaderRules(),
      // Pages are not stored by browsers or CDNs (so a deploy never serves HTML that points at
      // removed chunks). This used to be set by middleware.ts for every page, which made the
      // browser fetch /_next/data for each link and navigation; headers here cost nothing on the
      // client. Assets (/_next, files with an extension) and the API are excluded: the API gets
      // the same header from middleware.ts.
      ...['/', '/:path((?!_next/|api/)[^.]*)'].map((source) => ({ source, headers: [{ key: 'Cache-Control', value: PAGE_CACHE_CONTROL }, { key: 'Vercel-CDN-Cache-Control', value: PAGE_CACHE_CONTROL }] })),
      {
        source: '/service-worker.js',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=0, must-revalidate',
          },
        ],
      },
      {
        source: '/images/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=86400, stale-while-revalidate=604800',
          },
        ],
      },
      {
        source: '/manifest.json',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=3600, stale-while-revalidate=86400',
          },
        ],
      },
    ];
  },
};

module.exports = nextConfig;
