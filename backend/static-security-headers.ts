import type { RequestHandler } from 'express';

/**
 * Security headers for the static front served by Express in production
 * (Railway). Mirrors the "headers" block in vercel.json (S-13).
 * The enforced CSP is deliberately minimal; the full policy runs in
 * Report-Only mode until violations have been observed.
 */
const REPORT_ONLY_CSP = [
  "default-src 'self'",
  "script-src 'self' https://cloud.umami.is",
  "style-src 'self' 'unsafe-inline'",
  "font-src 'self' data:",
  "img-src 'self' data: blob: https:",
  "media-src 'self' blob: data:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://cloud.umami.is https://api-gateway.umami.is",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "frame-src 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

/** Public links whose token is the credential: never index, never leak via Referer. */
const PRIVATE_LINK = /^\/(?:p|proposta-viva|orkto-wrapped)\/[^/]+\/?$/;

export const staticSecurityHeaders: RequestHandler = (req, res, next) => {
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'");
  res.setHeader('Content-Security-Policy-Report-Only', REPORT_ONLY_CSP);
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Permissions-Policy', 'camera=(), geolocation=(), microphone=(self), payment=(), usb=(), interest-cohort=()');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  if (PRIVATE_LINK.test(req.path)) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.setHeader('Referrer-Policy', 'no-referrer');
  } else {
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  }
  next();
};
