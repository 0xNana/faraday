import { ECHO_SERVICES } from "./constants";
import { isIpAddress } from "./redact";
import { getNativeFetch } from "./leak-guard";
import { shieldedFetch } from "./tunnel";

export type EchoResult = {
  service: string;
  url: string;
  ip: string;
  ms: number;
};

function parseIp(body: string): string {
  const trimmed = body.trim();
  if (trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed) as { ip?: string };
    if (parsed.ip && isIpAddress(parsed.ip.trim())) return parsed.ip.trim();
  }
  const first = trimmed.split(/\s+/)[0] ?? "";
  if (isIpAddress(first)) return first;
  throw new Error(`Echo service did not return an IP address: ${trimmed.slice(0, 80)}`);
}

async function readEcho(
  url: string,
  fetcher: (input: string, init?: RequestInit) => Promise<Response>,
): Promise<{ ip: string; ms: number }> {
  const started = performance.now();
  const response = await fetcher(url, {
    headers: { accept: "application/json, text/plain" },
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    throw new Error(`Echo service returned HTTP ${response.status}`);
  }
  const ip = parseIp(await response.text());
  return { ip, ms: Math.round(performance.now() - started) };
}

export async function echoDirect(): Promise<EchoResult> {
  const native = getNativeFetch();
  const errors: string[] = [];
  for (const service of ECHO_SERVICES) {
    try {
      const result = await readEcho(service.url, native);
      return { service: service.name, url: service.url, ...result };
    } catch (error) {
      errors.push(`${service.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`All direct echo services failed. ${errors.join(" | ")}`);
}

export async function echoMixnet(preferredUrl?: string): Promise<EchoResult> {
  const ordered = preferredUrl
    ? [
        ...ECHO_SERVICES.filter((service) => service.url === preferredUrl),
        ...ECHO_SERVICES.filter((service) => service.url !== preferredUrl),
      ]
    : [...ECHO_SERVICES];
  const errors: string[] = [];
  for (const service of ordered) {
    try {
      const result = await readEcho(service.url, shieldedFetch);
      return { service: service.name, url: service.url, ...result };
    } catch (error) {
      errors.push(`${service.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`All mixnet echo services failed. ${errors.join(" | ")}`);
}

export async function echoBoth(): Promise<{
  direct: EchoResult;
  mixnet: EchoResult;
  differ: boolean;
}> {
  const direct = await echoDirect();
  const mixnet = await echoMixnet(direct.url);
  return { direct, mixnet, differ: direct.ip !== mixnet.ip };
}
