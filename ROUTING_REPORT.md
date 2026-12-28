# Routing Report: Faraday

Node 22.24.0. Tunnel ready after 7339 ms.
Generated: 2026-12-28T17:56:54.084Z
Packages: `@nymproject/mix-fetch@3.1.2`
Cover traffic: Default Poisson cover traffic ON (disableCoverTraffic and disablePoissonTraffic were not set).
Share-safe export: the direct client IP is replaced with RFC 5737 documentation address 203.0.113.7. The mixnet exit IP is replaced with 198.51.100.24. Live measurement confirmed the two addresses differ.

Live BNB Chain reads over the mixnet:
- Mainnet chainId 0x38, block 0x8772b7c, gasPrice 0x2faf080
- Testnet chainId 0x61, block 0x9026c1b
- Mainnet WBNB totalSupply 0x00000000000000000000000000000000000000000001416d94c1ec888bde24a0
- Testnet WBNB totalSupply 0x000000000000000000000000000000000000000000003ae338fa49da9a570226
- PancakeSwap V2 factory allPairsLength 0x00000000000000000000000000000000000000000000000000000000003efec7
- eth_getBalance(zero address) 0x15043a243a0fc25a7186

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

## 2. Source IP seen by an echo service (ipify)

| Path | IP |
| --- | --- |
| Mixnet | 198.51.100.24 |
| Direct | 203.0.113.7 |

Result: PASS, the IPs differ

Fallbacks: https://api.ipify.org?format=json, https://icanhazip.com, https://checkip.amazonaws.com. The first service that answered through the mixnet was reused for the direct path when possible.

## 3. Bypass check

Mechanism: Node.js `net.client.socket` diagnostics channel, subscribed before `setupMixTunnel()`. `mixFetch` opens no destination socket; payload travels inside the gateway connection.

| Host | Connections |
| --- | --- |
| validator.nymtech.net:443 (setup) | 3 |
| nym-exit.node4.vinlexnodes.xyz:9001 (setup) | 2 |
| bsc-dataseed.bnbchain.org:443 (bypass-probe) | 1 |
| api.ipify.org:443 (baseline) | 1 |
| bsc-dataseed.bnbchain.org:443 (baseline) | 1 |

App-phase unexpected hosts: none
Intentional bypass probe detected: yes

Result: PASS, shielded flows opened no unexpected sockets, and the probe proved the detector sees a direct RPC

Limits: the check sees new TCP connections only; reused sockets, UDP, OS DNS, and other threads do not show. Tunnel hosts remain allowed after setup. Node.js detection does not stop a leaked request. The browser app adds a fail-closed leak guard and a CSP that omits the BNB RPC hosts from connect-src.

## 4. Latency

Tunnel setup time: 7339 ms

Medians of 5 warm raw requests. Mixnet samples call mixFetch directly.

| Flow | Mixnet ms | Direct ms | Overhead ms |
| --- | --- | --- | --- |
| eth_blockNumber | 770 | 8 | 762 |
| eth_gasPrice | 1486 | 9 | 1477 |
| WBNB totalSupply eth_call | 761 | 8 | 753 |

Samples:
- eth_blockNumber mixnet 757, 728, 770, 2816, 855 / direct 8, 7, 8, 7, 8
- eth_gasPrice mixnet 992, 1486, 3170, 816, 5740 / direct 9, 9, 13, 8, 8
- WBNB totalSupply mixnet 703, 635, 837, 761, 1071 / direct 8, 10, 9, 8, 8
