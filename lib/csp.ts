import { ECHO_HOSTS, NYM_API_HOST } from "./constants";

export function buildCsp(options?: { development?: boolean }): string {
  const development = options?.development ?? false;
  const scriptSrc = [
    "'self'",
    "'unsafe-inline'",
    "'wasm-unsafe-eval'",
    development ? "'unsafe-eval'" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const connectSrc = [
    "'self'",
    `https://${NYM_API_HOST}`,
    "wss:",
    ...ECHO_HOSTS.map((host) => `https://${host}`),
    development ? "ws:" : "",
    development ? "http://localhost:*" : "",
    development ? "http://127.0.0.1:*" : "",
  ]
    .filter(Boolean)
    .join(" ");

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    "worker-src 'self' blob:",
    `connect-src ${connectSrc}`,
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export const PRODUCTION_CSP = buildCsp({ development: false });
