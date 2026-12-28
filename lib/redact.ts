const IPV4 =
  /\b(?:(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\.){3}(?:25[0-5]|2[0-4]\d|[01]?\d\d?)\b/g;
const IPV6 = /\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b/gi;
const ADDRESS = /\b0x[a-fA-F0-9]{40}\b/g;
const PRIVATE_KEY = /\b0x[a-fA-F0-9]{64}\b/g;

export function maskAddress(address: string | null | undefined): string {
  if (!address) return "—";
  if (address.length < 12) return address;
  return `${address.slice(0, 6)}…${address.slice(-4)}`;
}

export function documentationIp(
  kind: "direct" | "mixnet",
  index = 7,
): string {
  const octet = Math.min(254, Math.max(1, index));
  return kind === "direct" ? `203.0.113.${octet}` : `198.51.100.${octet}`;
}

export function redactIps(text: string, kind: "direct" | "mixnet" = "direct"): string {
  let n = 7;
  const mapped = new Map<string, string>();
  const replace = (match: string) => {
    const existing = mapped.get(match);
    if (existing) return existing;
    const next = documentationIp(kind, n);
    mapped.set(match, next);
    n += 1;
    return next;
  };
  return text.replace(IPV4, replace).replace(IPV6, replace);
}

export function redactAddresses(text: string): string {
  return text.replace(ADDRESS, (match) => maskAddress(match));
}

export function redactSecrets(text: string): string {
  return text.replace(PRIVATE_KEY, "0x[redacted-private-key]");
}

export function shareSafeText(
  text: string,
  options?: { redactClientIps?: boolean; maskWallets?: boolean },
): string {
  const redactClientIps = options?.redactClientIps ?? true;
  const maskWallets = options?.maskWallets ?? true;
  let next = redactSecrets(text);
  if (maskWallets) next = redactAddresses(next);
  if (redactClientIps) next = redactIps(next, "direct");
  return next;
}

export function isIpAddress(value: string): boolean {
  return (
    /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) ||
    /^[0-9a-f]*:[0-9a-f:.]+$/i.test(value)
  );
}
