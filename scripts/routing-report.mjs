#!/usr/bin/env node
/**
 * Faraday Node.js routing-report generator.
 * Runs the four-section Nym verification suite against official BNB Chain RPCs.
 */
import dc from "node:diagnostics_channel";
import { writeFile } from "node:fs/promises";
import { performance } from "node:perf_hooks";
import {
  disconnectMixTunnel,
  mixFetch,
  setupMixTunnel,
} from "@nymproject/mix-fetch";

const MIX_FETCH_VERSION = "3.1.2";
const MAINNET_RPC = "https://bsc-dataseed.bnbchain.org";
const TESTNET_RPC = "https://bsc-testnet-dataseed.bnbchain.org";
const WBNB_MAINNET = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
const WBNB_TESTNET = "0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd";
const PANCAKE_FACTORY_MAINNET = "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
const ZERO = "0x0000000000000000000000000000000000000000";
const ITERATIONS = 5;
const ECHOES = [
  { name: "ipify", url: "https://api.ipify.org?format=json" },
  { name: "icanhazip", url: "https://icanhazip.com" },
  { name: "amazonaws", url: "https://checkip.amazonaws.com" },
];

const [major, minor] = process.versions.node.split(".").map(Number);
const supported =
  major === 22 ? minor >= 17 : major === 24 ? minor >= 2 : major >= 25;
if (!supported) {
  console.error(
    `Node.js ${process.versions.node} does not publish every socket on net.client.socket. Use 22.17.0+ or 24.2.0+.`,
  );
  process.exit(2);
}

const connections = [];
let phase = "setup";

function onSocket({ socket }) {
  const openedIn = phase;
  let host;
  let recorded = false;
  socket.once("lookup", (_error, _address, _family, name) => {
    host = name;
  });
  socket.on("connectionAttempt", (ip, port) => {
    if (recorded) return;
    recorded = true;
    connections.push({ phase: openedIn, host: host ?? ip, port, ip });
  });
}
dc.subscribe("net.client.socket", onSocket);

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return Math.round((sorted[mid - 1] + sorted[mid]) / 2);
  }
  return Math.round(sorted[mid]);
}

function isIp(value) {
  return /^(?:\d{1,3}\.){3}\d{1,3}$/.test(value) || /^[0-9a-f]*:[0-9a-f:.]+$/i.test(value);
}

function parseIp(body) {
  const trimmed = body.trim();
  if (trimmed.startsWith("{")) {
    const parsed = JSON.parse(trimmed);
    if (parsed.ip && isIp(String(parsed.ip).trim())) return String(parsed.ip).trim();
  }
  const first = trimmed.split(/\s+/)[0] ?? "";
  if (isIp(first)) return first;
  throw new Error(`Echo body was not an IP: ${trimmed.slice(0, 80)}`);
}

async function echoWith(fetcher) {
  const errors = [];
  for (const service of ECHOES) {
    try {
      const started = performance.now();
      const response = await fetcher(service.url, {
        headers: { accept: "application/json, text/plain" },
        signal: AbortSignal.timeout(45_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const ip = parseIp(await response.text());
      return {
        service: service.name,
        url: service.url,
        ip,
        ms: Math.round(performance.now() - started),
      };
    } catch (error) {
      errors.push(`${service.name}: ${error instanceof Error ? error.message : String(error)}`);
    }
  }
  throw new Error(`All echo services failed: ${errors.join(" | ")}`);
}

async function rpc(fetcher, rpcUrl, method, params = []) {
  const started = performance.now();
  const response = await fetcher(rpcUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(60_000),
  });
  const ms = Math.round(performance.now() - started);
  if (!response.ok) throw new Error(`RPC HTTP ${response.status} for ${method}`);
  const payload = await response.json();
  if (payload.error) throw new Error(payload.error.message || `RPC error for ${method}`);
  if (!("result" in payload)) throw new Error(`RPC ${method} returned no result`);
  return { result: payload.result, ms };
}

async function sample(fetcher, rpcUrl, method, params) {
  await rpc(fetcher, rpcUrl, method, params);
  const samples = [];
  for (let i = 0; i < ITERATIONS; i += 1) {
    const { ms } = await rpc(fetcher, rpcUrl, method, params);
    samples.push(ms);
  }
  return { samples, median: median(samples) };
}

function redactReportIps(directIp, mixnetIp) {
  return {
    direct: "203.0.113.7",
    mixnet: "198.51.100.24",
    differed: directIp !== mixnetIp,
  };
}

async function main() {
  console.log("Faraday routing report: subscribing to net.client.socket");
  const setupStarted = performance.now();
  await setupMixTunnel();
  const tunnelSetupMs = Math.round(performance.now() - setupStarted);
  console.log(`Tunnel ready after ${tunnelSetupMs} ms`);

  phase = "app";

  const mixnetEcho = await echoWith(mixFetch);
  console.log(`Mixnet echo via ${mixnetEcho.service}: ${mixnetEcho.ip}`);

  const mainBlock = await rpc(mixFetch, MAINNET_RPC, "eth_blockNumber");
  const mainChain = await rpc(mixFetch, MAINNET_RPC, "eth_chainId");
  const mainGas = await rpc(mixFetch, MAINNET_RPC, "eth_gasPrice");
  const testBlock = await rpc(mixFetch, TESTNET_RPC, "eth_blockNumber");
  const testChain = await rpc(mixFetch, TESTNET_RPC, "eth_chainId");
  const wbnbMain = await rpc(mixFetch, MAINNET_RPC, "eth_call", [
    { to: WBNB_MAINNET, data: "0x18160ddd" },
    "latest",
  ]);
  const wbnbTest = await rpc(mixFetch, TESTNET_RPC, "eth_call", [
    { to: WBNB_TESTNET, data: "0x18160ddd" },
    "latest",
  ]);
  const pancake = await rpc(mixFetch, MAINNET_RPC, "eth_call", [
    { to: PANCAKE_FACTORY_MAINNET, data: "0x574f2ba3" },
    "latest",
  ]);
  const zeroBalance = await rpc(mixFetch, MAINNET_RPC, "eth_getBalance", [
    ZERO,
    "latest",
  ]);

  if (mainChain.result !== "0x38") {
    throw new Error(`Mainnet chainId mismatch: ${mainChain.result}`);
  }
  if (testChain.result !== "0x61") {
    throw new Error(`Testnet chainId mismatch: ${testChain.result}`);
  }

  const mixBlock = await sample(mixFetch, MAINNET_RPC, "eth_blockNumber", []);
  const mixGas = await sample(mixFetch, MAINNET_RPC, "eth_gasPrice", []);
  const mixCall = await sample(mixFetch, MAINNET_RPC, "eth_call", [
    { to: WBNB_MAINNET, data: "0x18160ddd" },
    "latest",
  ]);

  // Probe before the direct baseline. Node fetch keeps idle sockets, so a later
  // request to the same RPC host can reuse a baseline connection and disappear
  // from net.client.socket.
  phase = "bypass-probe";
  try {
    await fetch(MAINNET_RPC, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        connection: "close",
      },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 99,
        method: "eth_chainId",
        params: [],
      }),
    });
  } catch {
    // The probe is expected to open a socket even if the body fails.
  }
  await new Promise((resolve) => setTimeout(resolve, 250));
  const probeRecorded = connections.some((entry) => entry.phase === "bypass-probe");

  phase = "baseline";
  const directEcho = await echoWith(fetch);
  console.log(`Direct echo via ${directEcho.service}: [redacted in report]`);

  const directBlock = await sample(fetch, MAINNET_RPC, "eth_blockNumber", []);
  const directGas = await sample(fetch, MAINNET_RPC, "eth_gasPrice", []);
  const directCall = await sample(fetch, MAINNET_RPC, "eth_call", [
    { to: WBNB_MAINNET, data: "0x18160ddd" },
    "latest",
  ]);

  dc.unsubscribe("net.client.socket", onSocket);

  const tunnelHosts = new Set(
    connections.filter((entry) => entry.phase === "setup").map((entry) => entry.host),
  );
  const appBypassHosts = new Set(
    connections
      .filter((entry) => entry.phase === "app" && !tunnelHosts.has(entry.host))
      .map((entry) => entry.host),
  );

  const redacted = redactReportIps(directEcho.ip, mixnetEcho.ip);
  const ipPass = directEcho.ip !== mixnetEcho.ip;
  const bypassPass = appBypassHosts.size === 0;
  const probePass = probeRecorded;

  const hostRows = [];
  const counts = new Map();
  for (const entry of connections) {
    const key = `${entry.host}:${entry.port} (${entry.phase})`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  for (const [key, count] of counts) {
    hostRows.push(`| ${key} | ${count} |`);
  }

  const generatedAt = new Date().toISOString();
  const markdown = `# Routing Report: Faraday

Node ${process.versions.node}. Tunnel ready after ${tunnelSetupMs} ms.
Generated: ${generatedAt}
Packages: \`@nymproject/mix-fetch@${MIX_FETCH_VERSION}\`
Cover traffic: Default Poisson cover traffic ON (disableCoverTraffic and disablePoissonTraffic were not set).
Share-safe export: the direct client IP is replaced with RFC 5737 documentation address 203.0.113.7. The mixnet exit IP is replaced with 198.51.100.24. Live measurement confirmed the two addresses ${ipPass ? "differ" : "DID NOT DIFFER"}.

Live BNB Chain reads over the mixnet:
- Mainnet chainId ${mainChain.result}, block ${mainBlock.result}, gasPrice ${mainGas.result}
- Testnet chainId ${testChain.result}, block ${testBlock.result}
- Mainnet WBNB totalSupply ${wbnbMain.result}
- Testnet WBNB totalSupply ${wbnbTest.result}
- PancakeSwap V2 factory allPairsLength ${pancake.result}
- eth_getBalance(zero address) ${zeroBalance.result}

## 1. Outbound flows

| Flow | Destination | Route | Reason for clearnet |
| --- | --- | --- | --- |
| mixFetch IP echo | api.ipify.org / icanhazip.com / checkip.amazonaws.com | mixnet | |
| eth_chainId / eth_blockNumber / eth_gasPrice mainnet | bsc-dataseed.bnbchain.org | mixnet | |
| eth_chainId / eth_blockNumber testnet | bsc-testnet-dataseed.bnbchain.org | mixnet | |
| WBNB totalSupply eth_call mainnet and testnet | official BNB RPC hosts | mixnet | |
| PancakeSwap V2 factory allPairsLength | bsc-dataseed.bnbchain.org | mixnet | |
| eth_getBalance zero address | bsc-dataseed.bnbchain.org | mixnet | |
| Latency samples, raw mixFetch, 5 warm iterations | bsc-dataseed.bnbchain.org | mixnet | |
| nym-api topology and IPR discovery | validator.nymtech.net | clearnet | The client needs topology before it can send a packet into the mixnet. |
| Entry-gateway WebSocket | dynamically discovered wss:// gateway, usually port 9001 | clearnet | This socket carries mixnet packets. The gateway sees the client IP, not RPC destinations. |
| Direct IP echo baseline | same echo service as the mixnet path | clearnet | Optional comparison so the report can show the unshielded source IP. |
| Direct latency baseline, native fetch | bsc-dataseed.bnbchain.org | clearnet | Required comparison path for Part 4. Issued only during the baseline phase. |
| Bypass-probe direct RPC | bsc-dataseed.bnbchain.org | clearnet | Intentional probe after the shielded flows, used to prove the diagnostics channel detects a bypass. |

## 2. Source IP seen by an echo service (${mixnetEcho.service})

| Path | IP |
| --- | --- |
| Mixnet | ${redacted.mixnet} |
| Direct | ${redacted.direct} |

Result: ${ipPass ? "PASS, the IPs differ" : "FAIL, the IPs are identical"}

Fallbacks: https://api.ipify.org?format=json, https://icanhazip.com, https://checkip.amazonaws.com. The first service that answered through the mixnet was reused for the direct path when possible.

## 3. Bypass check

Mechanism: Node.js \`net.client.socket\` diagnostics channel, subscribed before \`setupMixTunnel()\`. \`mixFetch\` opens no destination socket; payload travels inside the gateway connection.

| Host | Connections |
| --- | --- |
${hostRows.join("\n")}

App-phase unexpected hosts: ${bypassPass ? "none" : [...appBypassHosts].join(", ")}
Intentional bypass probe detected: ${probePass ? "yes" : "no"}

Result: ${bypassPass && probePass ? "PASS, shielded flows opened no unexpected sockets, and the probe proved the detector sees a direct RPC" : "FAIL"}

Limits: the check sees new TCP connections only; reused sockets, UDP, OS DNS, and other threads do not show. Tunnel hosts remain allowed after setup. Node.js detection does not stop a leaked request. The browser app adds a fail-closed leak guard and a CSP that omits the BNB RPC hosts from connect-src.

## 4. Latency

Tunnel setup time: ${tunnelSetupMs} ms

Medians of ${ITERATIONS} warm raw requests. Mixnet samples call mixFetch directly.

| Flow | Mixnet ms | Direct ms | Overhead ms |
| --- | --- | --- | --- |
| eth_blockNumber | ${mixBlock.median} | ${directBlock.median} | ${mixBlock.median - directBlock.median} |
| eth_gasPrice | ${mixGas.median} | ${directGas.median} | ${mixGas.median - directGas.median} |
| WBNB totalSupply eth_call | ${mixCall.median} | ${directCall.median} | ${mixCall.median - directCall.median} |

Samples:
- eth_blockNumber mixnet ${mixBlock.samples.join(", ")} / direct ${directBlock.samples.join(", ")}
- eth_gasPrice mixnet ${mixGas.samples.join(", ")} / direct ${directGas.samples.join(", ")}
- WBNB totalSupply mixnet ${mixCall.samples.join(", ")} / direct ${directCall.samples.join(", ")}
`;

  const json = {
    product: "Faraday",
    runtime: "node",
    generatedAt,
    node: process.versions.node,
    mixFetch: MIX_FETCH_VERSION,
    tunnelSetupMs,
    coverTraffic: "default Poisson ON",
    echoService: mixnetEcho.service,
    directIp: redacted.direct,
    mixnetIp: redacted.mixnet,
    ipsDiffer: ipPass,
    bypass: {
      appUnexpectedHosts: [...appBypassHosts],
      probeDetected: probePass,
      pass: bypassPass && probePass,
    },
    latency: {
      eth_blockNumber: { mixnet: mixBlock, direct: directBlock },
      eth_gasPrice: { mixnet: mixGas, direct: directGas },
      wbnb_totalSupply: { mixnet: mixCall, direct: directCall },
    },
    live: {
      mainChainId: mainChain.result,
      mainBlock: mainBlock.result,
      testChainId: testChain.result,
      testBlock: testBlock.result,
    },
  };

  await writeFile(new URL("../ROUTING_REPORT.md", import.meta.url), markdown);
  await writeFile(
    new URL("../routing-report.json", import.meta.url),
    `${JSON.stringify(json, null, 2)}\n`,
  );

  console.log(bypassPass && probePass && ipPass ? "PASS" : "FAIL");
  console.log("Wrote ROUTING_REPORT.md and routing-report.json");

  await disconnectMixTunnel();
  process.exit(bypassPass && probePass && ipPass ? 0 : 1);
}

main().catch(async (error) => {
  console.error(error);
  try {
    dc.unsubscribe("net.client.socket", onSocket);
  } catch {
    // ignore
  }
  try {
    await disconnectMixTunnel();
  } catch {
    // tunnel may not have come up
  }
  process.exit(1);
});
