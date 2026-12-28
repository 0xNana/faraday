export function median(values: number[]): number {
  if (values.length === 0) return Number.NaN;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return Math.round(sorted[mid]);
}

export function formatMs(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return "—";
  return `${Math.round(value)} ms`;
}

export function formatHexQuantity(hex: string): string {
  try {
    return BigInt(hex).toString(10);
  } catch {
    return hex;
  }
}

export function formatWei(wei: bigint, decimals = 18, digits = 6): string {
  const base = 10n ** BigInt(decimals);
  const whole = wei / base;
  const frac = wei % base;
  const fracStr = frac.toString().padStart(decimals, "0").slice(0, digits);
  return `${whole.toString()}.${fracStr}`;
}
