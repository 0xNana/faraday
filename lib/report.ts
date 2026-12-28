import { MIX_FETCH_VERSION, MIX_TUNNEL_VERSION } from "./constants";
import { OUTBOUND_FLOWS, UNROUTABLE_BROWSER_SOURCES } from "./flows";
import { LEAK_GUARD_LIMITS } from "./leak-guard";
import { documentationIp, maskAddress } from "./redact";
import type { EchoResult } from "./echo";

export type LatencyRow = {
  flow: string;
  mixnetMs: number;
  directMs: number;
  mixnetSamples: number[];
  directSamples: number[];
};

export type BypassProof = {
  leakGuardBlocked: boolean;
  leakGuardMessage: string;
  cspBlocked: boolean;
  cspMessage: string;
};

export type RoutingReportInput = {
  runtime: "browser" | "node";
  generatedAt: string;
  nodeOrUserAgent: string;
  networkLabel: string;
  tunnelSetupMs: number | null;
  coverTraffic: string;
  echoService: string;
  directIp: string | null;
  mixnetIp: string | null;
  ipsDiffer: boolean | null;
  bypass: BypassProof | null;
  latency: LatencyRow[];
  extraNotes?: string[];
  walletAddress?: string | null;
  shareSafe: boolean;
  liveLedgerSummary?: string;
};

function displayIp(
  ip: string | null,
  kind: "direct" | "mixnet",
  shareSafe: boolean,
): string {
  if (!ip) return "—";
  if (!shareSafe) return ip;
  return documentationIp(kind);
}

export function buildRoutingReportMarkdown(input: RoutingReportInput): string {
  const directIp = displayIp(input.directIp, "direct", input.shareSafe);
  const mixnetIp = displayIp(input.mixnetIp, "mixnet", input.shareSafe);
  const wallet = input.walletAddress
    ? input.shareSafe
      ? maskAddress(input.walletAddress)
      : input.walletAddress
    : null;

  const flowRows = OUTBOUND_FLOWS.map(
    (flow) =>
      `| ${flow.flow} | ${flow.destination} | ${flow.route} | ${flow.reason} |`,
  ).join("\n");

  const latencyRows =
    input.latency.length === 0
      ? "| — | — | — | — |"
      : input.latency
          .map((row) => {
            const overhead = row.mixnetMs - row.directMs;
            return `| ${row.flow} | ${row.mixnetMs} | ${row.directMs} | ${overhead} |`;
          })
          .join("\n");

  const ipResult =
    input.ipsDiffer == null
      ? "NOT RUN"
      : input.ipsDiffer
        ? "PASS, the IPs differ"
        : "FAIL, the IPs are identical";

  const bypassResult = !input.bypass
    ? "NOT RUN"
    : input.bypass.leakGuardBlocked && input.bypass.cspBlocked
      ? "PASS, leak guard and Content Security Policy both blocked the direct RPC"
      : input.bypass.leakGuardBlocked || input.bypass.cspBlocked
        ? "PARTIAL, one enforcement layer blocked the direct RPC"
        : "FAIL, the direct RPC was not blocked";

  return `# Routing Report: Faraday

Faraday is a browser-native Nym mixnet RPC shield for BNB Chain wallets, dApps, and agents.
Runtime: ${input.runtime}. ${input.nodeOrUserAgent}
Generated: ${input.generatedAt}
Network under test: ${input.networkLabel}
Packages: \`@nymproject/mix-fetch@${MIX_FETCH_VERSION}\` (pulls \`@nymproject/mix-tunnel@${MIX_TUNNEL_VERSION}\`)
Cover traffic: ${input.coverTraffic}
Tunnel ready after ${input.tunnelSetupMs ?? "—"} ms.
${wallet ? `Wallet observed in this session: ${wallet}` : "No identifying wallet address is included."}
${input.shareSafe ? "Share-safe export: client IPs are replaced with RFC 5737 documentation addresses and wallet addresses are masked." : "Local unredacted view: live IPs and addresses are shown for the operator only."}

## 1. Outbound flows

Every destination Faraday contacts is listed below, including library bootstrap traffic.

| Flow | Destination | Route | Reason for clearnet / notes |
| --- | --- | --- | --- |
${flowRows}

Browser sources Faraday does not use, listed because a web runtime cannot route them:

${UNROUTABLE_BROWSER_SOURCES.map((item) => `- ${item}`).join("\n")}

${input.liveLedgerSummary ? `Live ledger summary: ${input.liveLedgerSummary}` : ""}

## 2. Source IP seen by an echo service (${input.echoService || "not measured"})

| Path | IP |
| --- | --- |
| Mixnet | ${mixnetIp} |
| Direct | ${directIp} |

Result: ${ipResult}

The mixnet path uses \`mixFetch\`. The direct path uses native \`fetch\` and is a permitted clearnet baseline. Fallbacks, in order: \`https://api.ipify.org?format=json\`, \`https://icanhazip.com\`, \`https://checkip.amazonaws.com\`.

## 3. Bypass check

Mechanism: page-level leak guard wrapping \`window.fetch\` and \`XMLHttpRequest.prototype.open\`, plus a Content Security Policy that omits \`bsc-dataseed.bnbchain.org\` and \`bsc-testnet-dataseed.bnbchain.org\` from \`connect-src\`. \`mixFetch\` never uses those browser APIs; payload leaves through the entry-gateway WebSocket.

Live test: Simulate Accidental RPC Leak attempts a direct \`fetch()\` to \`https://bsc-dataseed.bnbchain.org\`.

| Check | Result | Detail |
| --- | --- | --- |
| Leak guard | ${input.bypass ? (input.bypass.leakGuardBlocked ? "BLOCKED" : "NOT BLOCKED") : "NOT RUN"} | ${input.bypass?.leakGuardMessage || "—"} |
| Content Security Policy | ${input.bypass ? (input.bypass.cspBlocked ? "BLOCKED" : "NOT BLOCKED") : "NOT RUN"} | ${input.bypass?.cspMessage || "—"} |

Result: ${bypassResult}

Honest scope limits:

${LEAK_GUARD_LIMITS.map((item) => `- ${item}`).join("\n")}

Node.js reports use the \`net.client.socket\` diagnostics channel instead of CSP. That check detects unexpected TCP sockets; it does not stop them.

## 4. Latency

Tunnel setup time: ${input.tunnelSetupMs ?? "—"} ms

Medians of ${input.latency[0]?.mixnetSamples.length ?? 5} warm raw JSON-RPC requests. Mixnet samples call \`mixFetch\` directly so a viem client cache cannot report a fake 0 ms. Direct samples are the clearnet baseline described in Part 1.

| Flow | Mixnet ms | Direct ms | Overhead ms |
| --- | --- | --- | --- |
${latencyRows}

${(input.extraNotes ?? []).map((note) => `- ${note}`).join("\n")}
`;
}

export function buildRoutingReportJson(input: RoutingReportInput) {
  return {
    product: "Faraday",
    mixFetch: MIX_FETCH_VERSION,
    mixTunnel: MIX_TUNNEL_VERSION,
    ...input,
    directIp: displayIp(input.directIp, "direct", input.shareSafe),
    mixnetIp: displayIp(input.mixnetIp, "mixnet", input.shareSafe),
    walletAddress: input.walletAddress
      ? input.shareSafe
        ? maskAddress(input.walletAddress)
        : input.walletAddress
      : null,
    outboundFlows: OUTBOUND_FLOWS,
    leakGuardLimits: LEAK_GUARD_LIMITS,
  };
}

export function downloadText(filename: string, contents: string, mime: string) {
  const blob = new Blob([contents], { type: mime });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

export type { EchoResult };
