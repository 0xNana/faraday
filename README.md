# Faraday

Use BNB Chain without being seen.

Faraday sends a wallet's requests through a private network, so the services you use never see where you are or which wallets belong together. The landing page is `/`. The shielded terminal is `/terminal`. Every BNB Chain request for chain state, wallet lookup, market reads, and signed testnet broadcast travels through `@nymproject/mix-fetch@3.1.2`. If the private route is unavailable, Faraday stops. It never falls back to exposing you.

The official BNB RPC hosts are omitted from the Content Security Policy, so the browser itself blocks a direct clearnet RPC call.

Faraday hides the operator IP from the RPC provider. It does not hide on-chain addresses, amounts, or query contents.

## Architecture

```
Browser
  ├─ Leak guard wraps window.fetch and XMLHttpRequest
  ├─ CSP connect-src: self, validator.nymtech.net, wss:, IP-echo hosts
  │    bsc-dataseed.bnbchain.org and bsc-testnet-dataseed.bnbchain.org are absent
  └─ dynamic import("@nymproject/mix-fetch")
        └─ mix-tunnel worker + smolmix WASM
              ├─ clearnet: HTTPS topology from validator.nymtech.net
              ├─ clearnet: WSS to a discovered Nym entry gateway
              └─ mixFetch: BNB RPC and IP echo, exiting at a Nym IPR
```

- One memoized `setupMixTunnel()` per page load. After disconnect, reload to rebuild the tunnel.
- `viem` uses `http(rpcUrl, { fetchFn: mixFetch, timeout: 60_000 })` with `bsc` and `bscTestnet`.
- Latency samples are raw `mixFetch` JSON-RPC posts, not cached viem reads.
- Cover traffic and Poisson traffic stay at SDK defaults.
- No COOP/COEP headers are required.

## Fail-closed guarantees

| Control | Behavior |
| --- | --- |
| Mixnet routing | BNB JSON-RPC and mixnet IP echo use `mixFetch` only. |
| Leak guard | Page `fetch` / XHR to a BNB RPC host is classified `BLOCKED BYPASS` and rejected. |
| CSP | `connect-src` omits both official BNB RPC hosts. A native `fetch` to those hosts fails in the browser. |
| Cover traffic | Default Poisson cover traffic stays on. |

Clearnet exceptions, all listed in the routing report:

1. `https://validator.nymtech.net` — Nym topology bootstrap.
2. `wss://` entry gateway — carries mixnet packets; the gateway sees the client IP, not RPC destinations.
3. Direct IP echo — optional baseline via `api.ipify.org`, `icanhazip.com`, or `checkip.amazonaws.com`.
4. Same-origin assets and `/api/latency-baseline` — the browser cannot time a direct RPC because CSP blocks those hosts, so the latency baseline is measured server-side with public methods only.

## BNB Chain integration

| Item | Value |
| --- | --- |
| Mainnet RPC | `https://bsc-dataseed.bnbchain.org` (chain 56) |
| Testnet RPC | `https://bsc-testnet-dataseed.bnbchain.org` (chain 97) |
| Client | `viem` with `bsc` and `bscTestnet` |
| WBNB mainnet | `0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c` |
| WBNB testnet | `0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd` |
| Reads | `name`, `symbol`, `totalSupply`, `balanceOf`, PancakeSwap V2 factory/router |
| Broadcast | Local sign, then `eth_sendRawTransaction` over `mixFetch` on testnet |

## Live verification numbers

From the committed Node routing report (`npm run routing-report`, redacted):

| Check | Result |
| --- | --- |
| Tunnel setup | 4914 ms |
| Source IP | Mixnet and direct IPs differ (PASS) |
| Bypass probe | Shielded flows opened no unexpected sockets; the detector saw the intentional direct RPC (PASS) |
| `eth_blockNumber` median | mixnet 352 ms / direct 7 ms |
| `eth_gasPrice` median | mixnet 535 ms / direct 9 ms |
| WBNB `totalSupply` median | mixnet 599 ms / direct 7 ms |

Browser verification on the same integration: tunnel shielded, distinct direct and exit IPs, live testnet and mainnet block reads, WBNB and PancakeSwap reads, and **Simulate Accidental RPC Leak** blocked by both the leak guard and CSP.

## Quickstart

Node.js 22.17+ and npm.

```bash
npm install
npm run build
npm start
```

Open `http://127.0.0.1:3000` for the product page, then launch the terminal at `/terminal`.

1. Engage the shield and wait for **Shielded**.
2. Compare direct vs exit IP. The two addresses must differ.
3. Read the chain head, look up a wallet, and read WBNB plus PancakeSwap V2 reserves on testnet and mainnet.
4. Generate a testnet burner, fund it from the [BNB testnet faucet](https://www.bnbchain.org/en/testnet-faucet), then sign and broadcast. Public faucets may require a captcha or wallet connect. An unfunded burner still proves the mixnet broadcast path. A funded burner returns a tx hash and BscScan link.
5. Run **Test Rogue RPC Leak** and confirm both the leak guard and CSP block it.
6. Run the privacy audit and export the four-section routing report.

Headless report:

```bash
npm run routing-report
```

This writes redacted `ROUTING_REPORT.md` and `routing-report.json`.

## Vercel

The production build is a standard Next.js app. `next.config.ts` sets the CSP and security headers, including:

```
connect-src 'self' https://validator.nymtech.net wss: https://api.ipify.org https://icanhazip.com https://checkip.amazonaws.com
worker-src 'self' blob:
script-src ... 'wasm-unsafe-eval'
```

Deploy with the default Next.js build (`npm run build`). No extra Vercel headers file is required.

## Nym track mapping

| Criterion | Weight | Evidence |
| --- | --- | --- |
| Network-flow coverage | 30% | RPC and mixnet echo on `mixFetch`; every clearnet exception justified. |
| Routing report | 25% | Four sections: flows, source IP, bypass check, latency with tunnel setup on its own line. |
| End-to-end BNB Chain | 25% | Live mainnet and testnet reads over the mixnet, plus testnet raw broadcast. |
| BNB stack | 20% | Official RPCs, `viem`, WBNB, PancakeSwap V2, BscScan links. |

Out of scope: grid trading, MEV-sensitive swaps, bulk uploads, B402 merchant traffic, and on-chain mixers.

## Limits

- The RPC still sees the queried address, method, and timing.
- The leak guard cannot see iframes, `sendBeacon`, `<img>`, or `<script>`. Faraday uses none of those for chain traffic.
- A wallet extension may make its own RPC calls. Faraday never calls `eth_sendTransaction`.
- Mixnet latency is higher than direct RPC. Tunnel setup takes several seconds.
