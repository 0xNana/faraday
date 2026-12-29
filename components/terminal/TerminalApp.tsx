"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { isAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  LATENCY_ITERATIONS,
  NETWORKS,
  SAMPLE_LOOKUP_ADDRESS,
  TESTNET_FAUCET_URL,
  explorerAddressUrl,
  explorerTxUrl,
  type NetworkId,
} from "@/lib/constants";
import { echoBoth, echoDirect, echoMixnet, type EchoResult } from "@/lib/echo";
import {
  getNativeFetch,
  getTrafficHistory,
  installLeakGuard,
  subscribeTraffic,
  type TrafficEvent,
} from "@/lib/leak-guard";
import {
  buildRoutingReportJson,
  buildRoutingReportMarkdown,
  downloadText,
  type BypassProof,
  type LatencyRow,
} from "@/lib/report";
import {
  prepareTransfer,
  rawRpc,
  readChainHead,
  readPancake,
  readPancakeMarket,
  readWalletTelemetry,
  readWbnb,
  waitForReceipt,
} from "@/lib/rpc";
import { formatMs, formatWei, median } from "@/lib/stats";
import {
  disconnectTunnel,
  ensureTunnel,
  getSetupMs,
  isTunnelSpent,
  shieldedFetch,
  type TunnelUiState,
} from "@/lib/tunnel";
import { createBurnerWallet, signTransferLocally, type BurnerWallet } from "@/lib/wallet";
import { documentationIp, maskAddress } from "@/lib/redact";
import {
  BrandLockup,
  Button,
  CopyButton,
  EmptyState,
  Panel,
  SegmentedControl,
  SkeletonBlock,
  StatTile,
  StatusPill,
  Toggle,
} from "@/components/ui/Controls";

installLeakGuard();

type ViewId = "shield" | "explorer" | "broadcast" | "audit";

type HeadRead = {
  chainId: number;
  blockNumber: string;
  gasGwei: string;
  ms: number;
};

type WalletRead = {
  address: string;
  balance: string;
  nonce: number;
  wbnb: string;
  ms: number;
};

type MarketRead = {
  supply: string;
  pair: string;
  wbnbReserve: string;
  quoteReserve: string;
  quoteSymbol: string;
  impliedPrice: string;
  pairs: string;
  ms: number;
};

type BroadcastView = {
  title: string;
  detail: string;
  hash?: string;
  href?: string;
};

function subscribeHydration() {
  return () => {};
}

function eventLabel(event: TrafficEvent) {
  if (event.classification === "BLOCKED") return "Stopped";
  if (event.classification === "MIXNET") return "Private";
  return "Allowed";
}

export function TerminalApp() {
  const [view, setView] = useState<ViewId>("shield");
  const [networkId, setNetworkId] = useState<NetworkId>(97);
  const [tunnelState, setTunnelState] = useState<TunnelUiState>("disconnected");
  const [setupMs, setSetupMs] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [redactIps, setRedactIps] = useState(true);
  const [directEcho, setDirectEcho] = useState<EchoResult | null>(null);
  const [mixnetEcho, setMixnetEcho] = useState<EchoResult | null>(null);
  const [bypass, setBypass] = useState<BypassProof | null>(null);
  const [ledger, setLedger] = useState<TrafficEvent[]>(() =>
    typeof window === "undefined" ? [] : getTrafficHistory(),
  );
  const [lookup, setLookup] = useState("");
  const [head, setHead] = useState<HeadRead | null>(null);
  const [walletRead, setWalletRead] = useState<WalletRead | null>(null);
  const [marketRead, setMarketRead] = useState<MarketRead | null>(null);
  const [burner, setBurner] = useState<BurnerWallet | null>(null);
  const [importKey, setImportKey] = useState("");
  const [broadcast, setBroadcast] = useState<BroadcastView | null>(null);
  const [latency, setLatency] = useState<LatencyRow[]>([]);
  const [reportMd, setReportMd] = useState("");
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);

  const network = NETWORKS[networkId];

  useEffect(() => subscribeTraffic(() => setLedger(getTrafficHistory())), []);

  const directIp = directEcho ? (redactIps ? documentationIp("direct") : directEcho.ip) : "Not checked";
  const exitIp = mixnetEcho ? (redactIps ? documentationIp("mixnet") : mixnetEcho.ip) : "Not checked";

  const reportInput = useMemo(
    () => ({
      runtime: "browser" as const,
      generatedAt: hydrated ? new Date().toISOString() : "",
      nodeOrUserAgent: hydrated ? navigator.userAgent : "browser",
      networkLabel: network.name,
      tunnelSetupMs: setupMs,
      coverTraffic: "Default Poisson cover traffic ON (not disabled)",
      echoService: mixnetEcho?.service || directEcho?.service || "",
      directIp: directEcho?.ip ?? null,
      mixnetIp: mixnetEcho?.ip ?? null,
      ipsDiffer: directEcho && mixnetEcho ? directEcho.ip !== mixnetEcho.ip : null,
      bypass,
      latency,
      extraNotes: [
        "Cover traffic and Poisson traffic stay at SDK defaults.",
        "Latency mixnet samples are raw mixFetch JSON-RPC posts.",
        "Direct BNB RPC latency is measured by the same-origin baseline route because CSP omits the RPC hosts.",
      ],
      walletAddress: burner?.address ?? null,
      shareSafe: redactIps,
      liveLedgerSummary: `${ledger.length} page-context requests classified`,
    }),
    [hydrated, network.name, setupMs, mixnetEcho, directEcho, bypass, latency, burner, redactIps, ledger.length],
  );

  const reportPreview = !hydrated
    ? "The audit detail appears after the terminal is ready."
    : reportMd || buildRoutingReportMarkdown(reportInput);

  const auditPassed =
    Boolean(directEcho && mixnetEcho && directEcho.ip !== mixnetEcho.ip) &&
    Boolean(bypass?.leakGuardBlocked && bypass?.cspBlocked);

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await work();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function engageShield() {
    await run("Connecting the private route", async () => {
      setTunnelState("bootstrapping");
      const ms = await ensureTunnel();
      setSetupMs(ms);
      setTunnelState("shielded");
    });
    if (isTunnelSpent()) setTunnelState("spent");
    else if (!getSetupMs()) setTunnelState("failed");
  }

  async function dropShield() {
    await run("Turning the shield off", async () => {
      await disconnectTunnel();
      setTunnelState("spent");
    });
  }

  async function compareIps() {
    await run("Checking which address BNB Chain would see", async () => {
      const direct = await echoDirect();
      setDirectEcho(direct);
      if (tunnelState !== "shielded") {
        setTunnelState("bootstrapping");
        setSetupMs(await ensureTunnel());
        setTunnelState("shielded");
      }
      setMixnetEcho(await echoMixnet(direct.url));
    });
  }

  async function simulateLeak(): Promise<BypassProof> {
    let leakGuardBlocked = false;
    let leakGuardMessage = "";
    try {
      await fetch("https://bsc-dataseed.bnbchain.org", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
      });
      leakGuardMessage = "Leak guard did not throw";
    } catch (err) {
      leakGuardBlocked = true;
      leakGuardMessage = err instanceof Error ? err.message : String(err);
    }

    let cspBlocked = false;
    let cspMessage = "";
    try {
      await getNativeFetch()("https://bsc-dataseed.bnbchain.org", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] }),
      });
      cspMessage = "Native fetch reached the RPC host";
    } catch (err) {
      cspBlocked = true;
      cspMessage = err instanceof Error ? err.message : String(err);
    }

    const proof = { leakGuardBlocked, leakGuardMessage, cspBlocked, cspMessage };
    setBypass(proof);
    return proof;
  }

  async function readHead() {
    await run("Reading the latest block privately", async () => {
      const result = await readChainHead(networkId);
      setTunnelState("shielded");
      setSetupMs(getSetupMs());
      setHead({
        chainId: result.chainId,
        blockNumber: result.blockNumber.toString(),
        gasGwei: `${(Number(result.gasPrice) / 1e9).toFixed(2)} gwei`,
        ms: result.ms,
      });
    });
  }

  async function lookupWallet(address = lookup) {
    await run("Looking up the wallet privately", async () => {
      if (!isAddress(address)) throw new Error("Enter a valid BNB Chain address");
      const [telemetry, wbnb] = await Promise.all([
        readWalletTelemetry(networkId, address),
        readWbnb(networkId, address),
      ]);
      setTunnelState("shielded");
      setSetupMs(getSetupMs());
      setWalletRead({
        address: redactIps ? maskAddress(address) : address,
        balance: `${formatWei(telemetry.balance)} ${network.nativeSymbol}`,
        nonce: telemetry.nonce,
        wbnb: wbnb.balance == null ? "Unavailable" : formatWei(wbnb.balance, wbnb.decimals),
        ms: Math.max(telemetry.ms, wbnb.ms),
      });
    });
  }

  async function readMarket() {
    await run("Reading the market privately", async () => {
      const [wbnb, pancake, market] = await Promise.all([
        readWbnb(networkId),
        readPancake(networkId),
        readPancakeMarket(networkId),
      ]);
      setTunnelState("shielded");
      setSetupMs(getSetupMs());
      setMarketRead({
        supply: formatWei(wbnb.totalSupply, wbnb.decimals),
        pair: redactIps ? maskAddress(market.pair) : market.pair,
        wbnbReserve: formatWei(market.wbnbReserve, market.wbnbDecimals),
        quoteReserve: formatWei(market.quoteReserve, market.quoteDecimals),
        quoteSymbol: market.quoteSymbol,
        impliedPrice:
          market.impliedPrice == null
            ? "Unavailable"
            : `${market.impliedPrice.toFixed(4)} ${market.quoteSymbol}`,
        pairs: pancake.allPairsLength.toString(),
        ms: Math.max(wbnb.ms, pancake.ms, market.ms),
      });
    });
  }

  function generateBurner() {
    const next = createBurnerWallet();
    setBurner(next);
    setImportKey("");
    setBroadcast(null);
  }

  function importBurner() {
    const key = importKey.trim() as Hex;
    if (!/^0x[a-fA-F0-9]{64}$/.test(key)) {
      setError("Enter a 32-byte test private key.");
      return;
    }
    const account = privateKeyToAccount(key);
    setBurner({ privateKey: key, address: account.address });
    setBroadcast(null);
  }

  async function signAndBroadcast() {
    await run("Signing here and sending privately", async () => {
      if (networkId !== 97) throw new Error("Private sending is available on BNB Testnet.");
      if (!burner) throw new Error("Create a test wallet first.");
      const telemetry = await readWalletTelemetry(97, burner.address);
      if (telemetry.balance === 0n) {
        setBroadcast({
          title: "This test wallet has no tBNB yet",
          detail: "Fund it at the BNB testnet faucet, then send again.",
          href: TESTNET_FAUCET_URL,
        });
        return;
      }
      const prepared = await prepareTransfer(97, burner.address);
      const signed = await signTransferLocally({
        networkId: 97,
        privateKey: burner.privateKey,
        from: burner.address,
        to: burner.address,
        value: 0n,
        nonce: prepared.nonce,
        gas: 21000n,
        gasPrice: prepared.gasPrice,
      });
      setBroadcast({
        title: "Signed in this browser",
        detail: "The signed transaction is ready to leave through the private route.",
      });
      const hash = (await rawRpc<Hex>(NETWORKS[97].rpcUrl, "eth_sendRawTransaction", [signed])).result;
      const receipt = await waitForReceipt(97, hash);
      setBroadcast({
        title: receipt ? "Transaction confirmed" : "Transaction sent",
        detail: receipt?.blockNumber
          ? `Included in block ${BigInt(receipt.blockNumber).toString()}.`
          : "Waiting for confirmation.",
        hash,
        href: explorerTxUrl(97, hash),
      });
    });
  }

  async function measureLatency(): Promise<LatencyRow[]> {
    const flows: Array<{ flow: string; method: string; params: unknown[] }> = [
      { flow: "eth_blockNumber", method: "eth_blockNumber", params: [] },
      { flow: "eth_gasPrice", method: "eth_gasPrice", params: [] },
      {
        flow: "WBNB totalSupply eth_call",
        method: "eth_call",
        params: [{ to: network.wbnb, data: "0x18160ddd" }, "latest"],
      },
    ];
    const mixnetRows: Array<{ flow: string; samples: number[] }> = [];
    for (const flow of flows) {
      await rawRpc(network.rpcUrl, flow.method, flow.params, shieldedFetch);
      const samples: number[] = [];
      for (let i = 0; i < LATENCY_ITERATIONS; i += 1) {
        const { ms } = await rawRpc(network.rpcUrl, flow.method, flow.params, shieldedFetch);
        samples.push(ms);
      }
      mixnetRows.push({ flow: flow.flow, samples });
    }
    const baselineResponse = await fetch("/api/latency-baseline", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ networkId, iterations: LATENCY_ITERATIONS }),
    });
    const baseline = (await baselineResponse.json()) as {
      error?: string;
      flows?: Record<string, { median: number; samples: number[] }>;
    };
    if (!baselineResponse.ok || !baseline.flows) {
      throw new Error(baseline.error || "Direct latency baseline failed");
    }
    const directByFlow: Record<string, { median: number }> = {
      eth_blockNumber: baseline.flows.eth_blockNumber,
      eth_gasPrice: baseline.flows.eth_gasPrice,
      "WBNB totalSupply eth_call": baseline.flows.wbnb_totalSupply,
    };
    return mixnetRows.map((row) => ({
      flow: row.flow,
      mixnetMs: median(row.samples),
      directMs: directByFlow[row.flow].median,
      mixnetSamples: row.samples,
      directSamples: [],
    }));
  }

  async function runAudit() {
    await run("Checking that every request stayed private", async () => {
      setTunnelState("bootstrapping");
      const ms = await ensureTunnel();
      setSetupMs(ms);
      setTunnelState("shielded");
      const ips = await echoBoth();
      setDirectEcho(ips.direct);
      setMixnetEcho(ips.mixnet);
      const proof = await simulateLeak();
      const rows = await measureLatency();
      setLatency(rows);
      await readChainHead(networkId);
      setReportMd(
        buildRoutingReportMarkdown({
          ...reportInput,
          generatedAt: new Date().toISOString(),
          nodeOrUserAgent: navigator.userAgent,
          tunnelSetupMs: ms,
          echoService: ips.mixnet.service,
          directIp: ips.direct.ip,
          mixnetIp: ips.mixnet.ip,
          ipsDiffer: ips.differ,
          latency: rows,
          bypass: proof,
        }),
      );
    });
  }

  function exportReports() {
    const md = reportMd || buildRoutingReportMarkdown(reportInput);
    downloadText("ROUTING_REPORT.md", md, "text/markdown");
    downloadText(
      "routing-report.json",
      JSON.stringify(buildRoutingReportJson(reportInput), null, 2),
      "application/json",
    );
  }

  function changeNetwork(value: string) {
    setNetworkId(value === "mainnet" ? 56 : 97);
    setHead(null);
    setWalletRead(null);
    setMarketRead(null);
  }

  const maxLatency = Math.max(1, ...latency.flatMap((row) => [row.mixnetMs, row.directMs]));
  const shieldReady = tunnelState === "shielded";

  return (
    <div className="app-shell">
      <header className="app-bar">
        <BrandLockup />
        <div className="bar-cluster">
          <SegmentedControl
            label="BNB network"
            value={networkId === 97 ? "testnet" : "mainnet"}
            options={[
              { value: "testnet", label: "Testnet" },
              { value: "mainnet", label: "Mainnet" },
            ]}
            onChange={changeNetwork}
          />
          <StatusPill state={tunnelState} />
          <Toggle checked={redactIps} onChange={setRedactIps} label="Hide addresses" />
          {tunnelState === "shielded" ? (
            <Button variant="secondary" onClick={dropShield} disabled={!!busy}>
              Disconnect
            </Button>
          ) : tunnelState === "spent" || tunnelState === "failed" ? (
            <Button onClick={() => window.location.reload()}>Reload</Button>
          ) : (
            <Button onClick={engageShield} disabled={!!busy || tunnelState === "bootstrapping"}>
              Turn on shield
            </Button>
          )}
        </div>
      </header>

      <div className="app-body">
        <nav className="app-side" aria-label="Terminal views">
          {(
            [
              ["shield", "Shield"],
              ["explorer", "Explore"],
              ["broadcast", "Broadcast"],
              ["audit", "Audit"],
            ] as Array<[ViewId, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              aria-current={view === id ? "page" : undefined}
              onClick={() => setView(id)}
            >
              {label}
            </button>
          ))}
        </nav>

        <main className="stage">
          {busy ? (
            <div className="busy-banner" role="status">
              {busy}
            </div>
          ) : null}
          {error ? <div className="error-banner">{error}</div> : null}

          {view === "shield" ? (
            <>
              <Panel
                title="Shield"
                action={
                  <Button variant="secondary" onClick={compareIps} disabled={!!busy}>
                    Check addresses
                  </Button>
                }
              >
                {busy && !directEcho ? <SkeletonBlock /> : null}
                <div className="stat-grid">
                  <StatTile label="Start time" value={setupMs == null ? "Not started" : formatMs(setupMs)} />
                  <StatTile label="Your address" value={directIp} hint="What a direct request would show" />
                  <StatTile label="Exit address" value={exitIp} hint="What BNB Chain sees" />
                </div>
                <div className="timeline" aria-label="Private route">
                  <div><span>1</span>Your wallet</div>
                  <div><span>2</span>First hop</div>
                  <div><span>3</span>Second hop</div>
                  <div><span>4</span>Third hop</div>
                  <div><span>5</span>BNB Chain</div>
                </div>
                <div className="proof-cards">
                  <article className="proof-card exposed">
                    <span className="badge warn">Without the shield</span>
                    <p>The service can see where you are, which wallet you use, and when you asked.</p>
                  </article>
                  <article className="proof-card hidden">
                    <span className="badge ok">With Faraday</span>
                    <p>
                      {directEcho && mixnetEcho
                        ? directEcho.ip !== mixnetEcho.ip
                          ? "Live check: BNB Chain would see a different address from yours."
                          : "Live check failed: both paths showed the same address."
                        : "Turn on the shield, then check addresses. BNB Chain should see only the exit."}
                    </p>
                  </article>
                </div>
              </Panel>

              <Panel
                title="Test the shield"
                action={
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() => run("Testing the shield", async () => { await simulateLeak(); })}
                  >
                    Test the shield
                  </Button>
                }
              >
                <p className="muted">
                  This tries to reach BNB Chain directly. Faraday should stop that request.
                </p>
                {bypass ? (
                  <div className={bypass.leakGuardBlocked && bypass.cspBlocked ? "audit-pass" : "error-banner"}>
                    <h3>
                      {bypass.leakGuardBlocked && bypass.cspBlocked
                        ? "The direct request was stopped."
                        : "A direct request got through."}
                    </h3>
                    <details className="audit-detail">
                      <summary>Show what was checked</summary>
                      <p>App guard: {bypass.leakGuardBlocked ? "stopped" : "open"}</p>
                      <p>Browser policy: {bypass.cspBlocked ? "stopped" : "open"}</p>
                    </details>
                  </div>
                ) : (
                  <EmptyState
                    title="No test yet"
                    body="Run the check to confirm a direct request cannot leave this page."
                    action={
                      <Button
                        disabled={!!busy}
                        onClick={() => run("Testing the shield", async () => { await simulateLeak(); })}
                      >
                        Test the shield
                      </Button>
                    }
                  />
                )}
                <div className="event-list">
                  {ledger.length === 0 ? (
                    <p className="muted">Activity from this session will show up here.</p>
                  ) : (
                    ledger.slice(-8).map((event) => (
                      <div className="event-row" key={event.id}>
                        <span
                          className={`badge ${
                            event.classification === "MIXNET"
                              ? "ok"
                              : event.classification === "BLOCKED"
                                ? "bad"
                                : "info"
                          }`}
                        >
                          {eventLabel(event)}
                        </span>
                        <span>{event.host}</span>
                      </div>
                    ))
                  )}
                </div>
              </Panel>
            </>
          ) : null}

          {view === "explorer" ? (
            <>
              <Panel
                title="Latest block"
                action={
                  <Button onClick={readHead} disabled={!!busy}>
                    Read privately
                  </Button>
                }
              >
                {busy && !head ? <SkeletonBlock /> : null}
                {head ? (
                  <>
                    <div className="stat-grid">
                      <StatTile label="Block" value={head.blockNumber} />
                      <StatTile label="Network" value={network.name} />
                      <StatTile label="Fee" value={head.gasGwei} hint={formatMs(head.ms)} />
                    </div>
                    <div className="row" style={{ marginTop: 12 }}>
                      <a
                        className="text-link"
                        href={`${network.explorer}/block/${head.blockNumber}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        Open block on BscScan
                      </a>
                    </div>
                  </>
                ) : (
                  <EmptyState
                    title="No block read yet"
                    body="Read the latest block through the private route. The service will not see your address."
                    action={
                      <Button onClick={readHead} disabled={!!busy}>
                        Read privately
                      </Button>
                    }
                  />
                )}
              </Panel>

              <Panel title="Wallet lookup">
                <div className="field">
                  <label htmlFor="lookup">BNB address</label>
                  <input
                    id="lookup"
                    value={lookup}
                    onChange={(event) => setLookup(event.target.value)}
                    placeholder="0x…"
                    autoComplete="off"
                  />
                </div>
                <div className="row" style={{ marginTop: 10 }}>
                  <Button onClick={() => lookupWallet()} disabled={!!busy}>
                    Look up privately
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={!!busy}
                    onClick={() => {
                      setLookup(SAMPLE_LOOKUP_ADDRESS);
                      void lookupWallet(SAMPLE_LOOKUP_ADDRESS);
                    }}
                  >
                    Use sample address
                  </Button>
                </div>
                {walletRead ? (
                  <div className="stat-grid" style={{ marginTop: 14 }}>
                    <StatTile label="Balance" value={walletRead.balance} />
                    <StatTile label="Transactions" value={String(walletRead.nonce)} />
                    <StatTile label="WBNB" value={walletRead.wbnb} hint={formatMs(walletRead.ms)} />
                  </div>
                ) : (
                  <EmptyState
                    title="Look up a wallet"
                    body="The request travels privately, so the service does not see where you are."
                  />
                )}
                {isAddress(lookup) ? (
                  <div className="row" style={{ marginTop: 8 }}>
                    <CopyButton value={lookup} label="Copy address" />
                    <a className="text-link" href={explorerAddressUrl(networkId, lookup)} target="_blank" rel="noreferrer">
                      Open address on BscScan
                    </a>
                  </div>
                ) : null}
              </Panel>

              <Panel
                title="WBNB market"
                action={
                  <Button onClick={readMarket} disabled={!!busy}>
                    Read market
                  </Button>
                }
              >
                {marketRead ? (
                  <div className="stat-grid">
                    <StatTile label="Price" value={marketRead.impliedPrice} hint="From the WBNB and USDT reserves" />
                    <StatTile label="WBNB reserve" value={marketRead.wbnbReserve} />
                    <StatTile label={`${marketRead.quoteSymbol} reserve`} value={marketRead.quoteReserve} />
                    <StatTile label="WBNB supply" value={marketRead.supply} />
                    <StatTile label="Pairs" value={marketRead.pairs} />
                    <StatTile label="Read time" value={formatMs(marketRead.ms)} />
                  </div>
                ) : (
                  <EmptyState
                    title="No market read yet"
                    body="Read WBNB supply and the live WBNB market through the private route."
                    action={
                      <Button onClick={readMarket} disabled={!!busy}>
                        Read market
                      </Button>
                    }
                  />
                )}
              </Panel>
            </>
          ) : null}

          {view === "broadcast" ? (
            <Panel title="Broadcast">
              <p className="muted">
                Faraday signs in this browser and sends the transaction only through the private route.
              </p>
              {networkId !== 97 ? (
                <EmptyState
                  title="Switch to Testnet to send"
                  body="Private sending is available on BNB Testnet, so a real wallet is never put at risk."
                  action={
                    <Button variant="secondary" onClick={() => changeNetwork("testnet")}>
                      Switch to Testnet
                    </Button>
                  }
                />
              ) : (
                <>
                  {burner ? (
                    <>
                      <div className="field">
                        <label htmlFor="test-key">Test private key, kept in memory</label>
                        <input
                          id="test-key"
                          type="password"
                          value={importKey}
                          onChange={(event) => setImportKey(event.target.value)}
                          placeholder="0x…"
                          autoComplete="off"
                        />
                      </div>
                      <div className="row" style={{ marginTop: 10 }}>
                        <Button variant="secondary" onClick={generateBurner} disabled={!!busy}>
                          Create another wallet
                        </Button>
                        <Button variant="secondary" onClick={importBurner} disabled={!!busy}>
                          Import test key
                        </Button>
                        <Button onClick={signAndBroadcast} disabled={!!busy}>
                          Sign and send
                        </Button>
                      </div>
                      <p className="notice" style={{ marginTop: 12 }}>
                        Active wallet {redactIps ? maskAddress(burner.address) : burner.address}. The key
                        stays in this page and is never written to the audit.
                      </p>
                    </>
                  ) : (
                    <>
                      <EmptyState
                        title="Create a test wallet"
                        body="A new test wallet is created in this browser. Nothing is sent until you ask."
                        action={
                          <Button onClick={generateBurner} disabled={!!busy}>
                            Create test wallet
                          </Button>
                        }
                      />
                      <div className="field" style={{ marginTop: 8 }}>
                        <label htmlFor="test-key">Or import a test private key, kept in memory</label>
                        <input
                          id="test-key"
                          type="password"
                          value={importKey}
                          onChange={(event) => setImportKey(event.target.value)}
                          placeholder="0x…"
                          autoComplete="off"
                        />
                      </div>
                      <div className="row" style={{ marginTop: 10 }}>
                        <Button variant="secondary" onClick={importBurner} disabled={!!busy}>
                          Import test key
                        </Button>
                      </div>
                    </>
                  )}
                  {broadcast ? (
                    <div className="stat-grid" style={{ marginTop: 14 }}>
                      <StatTile label="Result" value={broadcast.title} hint={broadcast.detail} />
                      {broadcast.hash ? <StatTile label="Transaction" value={`${broadcast.hash.slice(0, 10)}…`} /> : null}
                    </div>
                  ) : null}
                  {broadcast?.hash ? <CopyButton value={broadcast.hash} label="Copy transaction" /> : null}
                  {broadcast?.href ? (
                    <div className="row" style={{ marginTop: 8 }}>
                      <a className="text-link" href={broadcast.href} target="_blank" rel="noreferrer">
                        {broadcast.hash ? "Open transaction on BscScan" : "Open BNB testnet faucet"}
                      </a>
                    </div>
                  ) : null}
                </>
              )}
            </Panel>
          ) : null}

          {view === "audit" ? (
            <Panel
              title="Audit"
              action={
                <div className="row">
                  <Button onClick={runAudit} disabled={!!busy}>
                    Run audit
                  </Button>
                  <Button variant="secondary" onClick={exportReports} disabled={!!busy}>
                    Download
                  </Button>
                </div>
              }
            >
              {busy && !auditPassed ? <SkeletonBlock /> : null}
              {auditPassed ? (
                <div className="audit-pass">
                  <h3>Every request stayed private. Nothing leaked.</h3>
                  <p className="muted">The exit address differed from yours, and a direct request was stopped.</p>
                </div>
              ) : (
                <EmptyState
                  title="Run the privacy check"
                  body="Faraday will turn on the shield, compare addresses, test a direct request, and time a few reads."
                  action={
                    <Button onClick={runAudit} disabled={!!busy}>
                      Run audit
                    </Button>
                  }
                />
              )}
              <div className="stat-grid" style={{ marginTop: 16 }}>
                <StatTile label="Start time" value={setupMs == null ? "Not started" : formatMs(setupMs)} />
                <StatTile
                  label="Addresses"
                  value={
                    directEcho && mixnetEcho
                      ? directEcho.ip !== mixnetEcho.ip
                        ? "Different"
                        : "Same"
                      : "Not checked"
                  }
                />
                <StatTile
                  label="Direct request"
                  value={bypass ? (bypass.leakGuardBlocked && bypass.cspBlocked ? "Stopped" : "Open") : "Not checked"}
                />
              </div>
              {latency.length > 0 ? (
                <div className="bars" style={{ marginTop: 16 }}>
                  {latency.map((row) => (
                    <div className="bar-row" key={row.flow}>
                      <div className="row" style={{ justifyContent: "space-between" }}>
                        <span>{row.flow === "eth_blockNumber" ? "Latest block" : row.flow === "eth_gasPrice" ? "Network fee" : "WBNB supply"}</span>
                        <span>
                          {row.mixnetMs} ms private · {row.directMs} ms direct
                        </span>
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill mix" style={{ width: `${(row.mixnetMs / maxLatency) * 100}%` }} />
                      </div>
                      <div className="bar-track">
                        <div className="bar-fill direct" style={{ width: `${(row.directMs / maxLatency) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}
              {hydrated && (reportMd || auditPassed) ? (
                <details className="audit-detail">
                  <summary>Show audit detail</summary>
                  <pre>{reportPreview}</pre>
                  <CopyButton value={reportPreview} label="Copy detail" />
                </details>
              ) : null}
              {!shieldReady && tunnelState === "disconnected" ? (
                <p className="muted">The audit turns the shield on if it is not already running.</p>
              ) : null}
            </Panel>
          ) : null}
        </main>
      </div>
    </div>
  );
}
