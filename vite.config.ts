import tailwindcss from "@tailwindcss/vite";
import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// The browser only lets the app load code, styles, fonts and images from its own site, and only talk
// to its own site (to download catalog.json). Your cards and purchases have nowhere else to go, even
// if a future change or a package tried to send them. Inline scripts are blocked too.
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "manifest-src 'self'",
  "worker-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join('; ');

// Sent by the web host (Cloudflare Pages reads dist/_headers) with every file. These add what a page
// can't set for itself:
// - frame-ancestors / X-Frame-Options: no other site can show the app inside its own page (clickjacking).
// - X-Content-Type-Options: the browser never guesses a file's type, so a data file can't run as a script.
// - Referrer-Policy: opening a bank's terms link doesn't tell the bank which page you came from.
// - Permissions-Policy: the app can't ask for the camera, microphone, location or payments.
// - Cross-Origin-Opener-Policy: a page opened from the app can't reach back into it.
// - Strict-Transport-Security: browsers only ever use the secure (https) address.
const SECURITY_HEADERS: Record<string, string> = {
  'Content-Security-Policy': `${CONTENT_SECURITY_POLICY}; frame-ancestors 'none'`,
  'X-Frame-Options': 'DENY',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Strict-Transport-Security': 'max-age=31536000',
};

// The policy goes in the built page itself, and (with the other headers) in dist/_headers for the host.
// Build only: the development server injects inline scripts, which the policy would block.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'content-security-policy',
    apply: 'build',
    transformIndexHtml: () => [
      { tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: CONTENT_SECURITY_POLICY }, injectTo: 'head-prepend' },
    ],
    generateBundle() {
      const lines = Object.entries(SECURITY_HEADERS).map(([name, value]) => `  ${name}: ${value}`);
      this.emitFile({ type: 'asset', fileName: '_headers', source: ['/*', ...lines, ''].join('\n') });
    },
  };
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    tailwindcss(),
    react(),
    contentSecurityPolicy(),
    // Makes the app installable ("Add to Home Screen") and lets it open without a connection.
    VitePWA({
      // A new version is picked up the next time the app is opened, with no "update" prompt.
      registerType: 'autoUpdate',
      // The icons are already stored by the globPatterns below; don't add them a second time.
      includeManifestIcons: false,
      manifest: {
        id: '/',
        name: 'Which card?',
        short_name: 'Which card',
        description: 'Pick which of your cards earns the most at the till. Your cards and purchases stay on your phone.',
        lang: 'en-GB',
        dir: 'ltr',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'portrait',
        // The page background in src/index.css (the dark Figma design), so the status bar and
        // splash screen match the app instead of flashing a different colour.
        theme_color: '#0c100e',
        background_color: '#0c100e',
        categories: ['finance', 'shopping', 'utilities'],
        // Made from public/icon.svg by `npm run icons`.
        // icon-512.png keeps its mark inside the safe area, so Android can also crop it into a circle (maskable).
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Store the app, its fonts and the card catalogue on the device, so the till works with no signal.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,json,woff2}'],
      },
    }),
  ],
})
