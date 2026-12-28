export type FlowRoute = "mixnet" | "clearnet";

export type OutboundFlow = {
  id: string;
  flow: string;
  destination: string;
  route: FlowRoute;
  reason: string;
};

export const OUTBOUND_FLOWS: OutboundFlow[] = [
  {
    id: "rpc-block",
    flow: "eth_blockNumber / eth_gasPrice / eth_chainId",
    destination: "bsc-dataseed.bnbchain.org and bsc-testnet-dataseed.bnbchain.org",
    route: "mixnet",
    reason: "Official BNB Chain JSON-RPC, issued only through mixFetch.",
  },
  {
    id: "rpc-wallet",
    flow: "eth_getBalance / eth_getTransactionCount",
    destination: "Official BNB Chain RPC hosts",
    route: "mixnet",
    reason: "Wallet telemetry. The RPC sees the mixnet exit IP, not the operator IP.",
  },
  {
    id: "rpc-call",
    flow: "eth_call (WBNB, PancakeSwap V2 Factory/Router, custom ABI)",
    destination: "Official BNB Chain RPC hosts",
    route: "mixnet",
    reason: "Contract reads travel as JSON-RPC POST bodies through the tunnel.",
  },
  {
    id: "rpc-broadcast",
    flow: "eth_sendRawTransaction (BNB Testnet)",
    destination: "bsc-testnet-dataseed.bnbchain.org",
    route: "mixnet",
    reason: "Signed locally in the browser, then broadcast only through mixFetch.",
  },
  {
    id: "rpc-gas",
    flow: "eth_estimateGas / eth_getTransactionReceipt / eth_maxPriorityFeePerGas",
    destination: "Official BNB Chain RPC hosts",
    route: "mixnet",
    reason: "Transaction preparation and confirmation reads stay on the mixnet.",
  },
  {
    id: "mixnet-echo",
    flow: "IP echo over mixFetch",
    destination: "api.ipify.org, icanhazip.com, checkip.amazonaws.com",
    route: "mixnet",
    reason: "Proves the echo service sees the mixnet exit IP.",
  },
  {
    id: "nym-api",
    flow: "Nym topology and IPR discovery (library bootstrap)",
    destination: "https://validator.nymtech.net",
    route: "clearnet",
    reason:
      "Required mixnet bootstrap. The client must fetch topology before it can send a packet into the mixnet. The nym-api sees the client IP, not BNB RPC destinations.",
  },
  {
    id: "entry-gateway",
    flow: "Entry-gateway WebSocket (library transport)",
    destination: "wss:// dynamically discovered Nym entry gateway, usually port 9001",
    route: "clearnet",
    reason:
      "This socket carries Sphinx packets into the mixnet. The gateway sees the client IP, not the HTTPS destinations of mixFetch requests.",
  },
  {
    id: "direct-echo",
    flow: "Direct IP echo baseline",
    destination: "api.ipify.org, with icanhazip.com and checkip.amazonaws.com as fallbacks",
    route: "clearnet",
    reason:
      "Optional comparison baseline so the operator can see the unshielded source IP. It is not a BNB Chain RPC or wallet lookup.",
  },
  {
    id: "direct-latency",
    flow: "Direct latency baseline for three BNB RPC methods",
    destination:
      "Browser: same-origin /api/latency-baseline, which then calls official BNB RPCs from the Next.js server. Node CLI: native fetch to the official RPC hosts.",
    route: "clearnet",
    reason:
      "Browser CSP omits the BNB RPC hosts, so the page cannot issue a direct RPC. The baseline uses public methods and a well-known address, never the operator wallet. The Node report measures direct RPC from the local process.",
  },
  {
    id: "same-origin",
    flow: "Faraday application assets and same-origin report helpers",
    destination: "self",
    route: "clearnet",
    reason: "HTML, JS, CSS, and the latency-baseline route are served by Faraday itself.",
  },
  {
    id: "wallet-extension",
    flow: "EIP-1193 wallet extension (optional)",
    destination: "Local window.ethereum only",
    route: "clearnet",
    reason:
      "Faraday talks to the injected wallet in-process. A wallet extension may still make its own RPC calls outside this page; Faraday never asks the wallet to broadcast.",
  },
];

export const UNROUTABLE_BROWSER_SOURCES = [
  "Cross-origin iframes (Faraday embeds none)",
  "navigator.sendBeacon (unused)",
  "EventSource (unused)",
  "<img> and <script> third-party tags (unused)",
  "Prefetch hints to BNB RPC hosts (none issued)",
];
