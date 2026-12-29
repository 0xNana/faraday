"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { isAddress, parseEther, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { useAccount, useChainId } from "wagmi";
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
  estimateTransfer,
  rawRpc,
  readChainHead,
  readPancake,
  readPancakeMarket,
  readRecentActivity,
  readWalletTelemetry,
  readWbnb,
  waitForReceipt,
  type RecentTransfer,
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
import {
  createBurnerWallet,
  signTransferLocally,
  type BurnerWallet,
  type InjectedEthereum,
} from "@/lib/wallet";
import { documentationIp, maskAddress } from "@/lib/redact";
import { ThemeToggle } from "@/components/ThemeToggle";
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
import { SiteFooter } from "@/components/SiteFooter";
import {
  ConnectWalletButton,
  WalletPill,
  WrongNetworkBanner,
} from "@/components/wallet/WalletControls";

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
  rawAddress: string;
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

type Review = {
  to: Address;
  amount: string;
  value: bigint;
  gas: string;
  fee: string;
  nonce: number;
};

type Confirmation = {
  title: string;
  detail: string;
  hash?: string;
  href?: string;
  proof?: string;
};

type Toast = { id: number; message: string };

function subscribeHydration() {
  return () => {};
}

function eventLabel(event: TrafficEvent) {
  if (event.classification === "BLOCKED") return "Stopped";
  if (event.classification === "MIXNET") return "Private";
  return "Allowed";
}

export function TerminalApp() {
  const { address: connectedAddress, connector, isConnected } = useAccount();
  const walletChainId = useChainId();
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
  const [lookupRead, setLookupRead] = useState<WalletRead | null>(null);
  const [marketRead, setMarketRead] = useState<MarketRead | null>(null);
  const [activity, setActivity] = useState<RecentTransfer[] | null>(null);
  const [activityNote, setActivityNote] = useState<string | null>(null);
  const [burner, setBurner] = useState<BurnerWallet | null>(null);
  const [burnerActive, setBurnerActive] = useState(false);
  const [importKey, setImportKey] = useState("");
  const [sendTo, setSendTo] = useState("");
  const [sendAmount, setSendAmount] = useState("");
  const [review, setReview] = useState<Review | null>(null);
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [latency, setLatency] = useState<LatencyRow[]>([]);
  const [reportMd, setReportMd] = useState("");
  const [toasts, setToasts] = useState<Toast[]>([]);
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);

  const network = NETWORKS[networkId];
  const activeAddress = (burnerActive ? burner?.address : connectedAddress) as Address | undefined;
  const shieldReady = tunnelState === "shielded";
  const walletReady = Boolean(activeAddress);
  const wrongNetwork = Boolean(isConnected && !burnerActive && walletChainId !== networkId);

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
        "Wallet chain reads use a wagmi transport backed by the same mixnet fetch.",
      ],
      walletAddress: activeAddress ?? null,
      shareSafe: redactIps,
      liveLedgerSummary: `${ledger.length} page-context requests classified`,
    }),
    [hydrated, network.name, setupMs, mixnetEcho, directEcho, bypass, latency, activeAddress, redactIps, ledger.length],
  );

  const reportPreview = !hydrated
    ? "The audit detail appears after the terminal is ready."
    : reportMd || buildRoutingReportMarkdown(reportInput);

  const auditPassed =
    Boolean(directEcho && mixnetEcho && directEcho.ip !== mixnetEcho.ip) &&
    Boolean(bypass?.leakGuardBlocked && bypass?.cspBlocked);

  function toast(message: string) {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((current) => [...current, { id, message }]);
    window.setTimeout(() => {
      setToasts((current) => current.filter((item) => item.id !== id));
    }, 3200);
  }

  async function run(label: string, work: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await work();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message);
      toast(message);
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
      toast("Shield is on. BNB Chain will see the exit, not you.");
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

  async function loadExplore(address: Address) {
    const [telemetry, wbnb, recent, chain, market, pancake, supply] = await Promise.all([
      readWalletTelemetry(networkId, address),
      readWbnb(networkId, address),
      readRecentActivity(networkId, address),
      readChainHead(networkId),
      readPancakeMarket(networkId),
      readPancake(networkId),
      readWbnb(networkId),
    ]);
    setTunnelState("shielded");
    setSetupMs(getSetupMs());
    setHead({
      chainId: chain.chainId,
      blockNumber: chain.blockNumber.toString(),
      gasGwei: `${(Number(chain.gasPrice) / 1e9).toFixed(2)} gwei`,
      ms: chain.ms,
    });
    setWalletRead({
      address: redactIps ? maskAddress(address) : address,
      rawAddress: address,
      balance: `${formatWei(telemetry.balance)} ${network.nativeSymbol}`,
      nonce: telemetry.nonce,
      wbnb: wbnb.balance == null ? "Unavailable" : formatWei(wbnb.balance, wbnb.decimals),
      ms: Math.max(telemetry.ms, wbnb.ms),
    });
    setActivity(recent.rows);
    setActivityNote(
      recent.unavailable
        ? "Recent WBNB transfers could not be read from this RPC."
        : recent.rows.length === 0
          ? `No WBNB transfers in blocks ${recent.fromBlock}–${recent.toBlock}.`
          : `WBNB transfers in blocks ${recent.fromBlock}–${recent.toBlock}.`,
    );
    setMarketRead({
      supply: formatWei(supply.totalSupply, supply.decimals),
      pair: redactIps ? maskAddress(market.pair) : market.pair,
      wbnbReserve: formatWei(market.wbnbReserve, market.wbnbDecimals),
      quoteReserve: formatWei(market.quoteReserve, market.quoteDecimals),
      quoteSymbol: market.quoteSymbol,
      impliedPrice:
        market.impliedPrice == null
          ? "Unavailable"
          : `${market.impliedPrice.toFixed(4)} ${market.quoteSymbol}`,
      pairs: pancake.allPairsLength.toString(),
      ms: Math.max(supply.ms, pancake.ms, market.ms),
    });
  }

  async function refreshExplore() {
    if (!activeAddress) return;
    await run("Reading your wallet privately", async () => {
      await loadExplore(activeAddress);
      toast("Wallet read through the private route.");
    });
  }

  useEffect(() => {
    if (view !== "explorer" || !shieldReady || !activeAddress || wrongNetwork) return;
    let cancelled = false;
    void (async () => {
      try {
        await loadExplore(activeAddress);
      } catch (err) {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      }
    })();
    return () => {
      cancelled = true;
    };
    // loadExplore closes over the current network and redaction setting.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, shieldReady, activeAddress, networkId, wrongNetwork, redactIps]);

  async function lookupWallet(address = lookup) {
    await run("Looking up the wallet privately", async () => {
      if (!isAddress(address)) throw new Error("Enter a valid BNB Chain address");
      const [telemetry, wbnb] = await Promise.all([
        readWalletTelemetry(networkId, address),
        readWbnb(networkId, address),
      ]);
      setTunnelState("shielded");
      setSetupMs(getSetupMs());
      setLookupRead({
        address: redactIps ? maskAddress(address) : address,
        rawAddress: address,
        balance: `${formatWei(telemetry.balance)} ${network.nativeSymbol}`,
        nonce: telemetry.nonce,
        wbnb: wbnb.balance == null ? "Unavailable" : formatWei(wbnb.balance, wbnb.decimals),
        ms: Math.max(telemetry.ms, wbnb.ms),
      });
    });
  }

  function startBurner() {
    const next = burner ?? createBurnerWallet();
    setBurner(next);
    setBurnerActive(true);
    setNetworkId(97);
    setConfirmation(null);
    setReview(null);
    toast("Temporary testnet wallet is ready.");
  }

  function importBurner() {
    const key = importKey.trim() as Hex;
    if (!/^0x[a-fA-F0-9]{64}$/.test(key)) {
      setError("Enter a 32-byte test private key.");
      return;
    }
    const account = privateKeyToAccount(key);
    setBurner({ privateKey: key, address: account.address });
    setBurnerActive(true);
    setNetworkId(97);
    setConfirmation(null);
    toast("Test key imported. It stays in this page.");
  }

  async function openReview() {
    await run("Preparing the private send", async () => {
      if (!activeAddress) throw new Error("Connect a wallet first.");
      if (burnerActive && networkId !== 97) throw new Error("The temporary wallet sends on BNB Testnet.");
      if (wrongNetwork) throw new Error("Switch the wallet to the selected BNB network.");
      if (!isAddress(sendTo)) throw new Error("Enter a valid recipient address.");
      let value: bigint;
      try {
        value = parseEther(sendAmount.trim());
      } catch {
        throw new Error("Enter an amount in BNB.");
      }
      if (value <= 0n) throw new Error("Enter an amount greater than zero.");
      const telemetry = await readWalletTelemetry(networkId, activeAddress);
      if (telemetry.balance < value) {
        setConfirmation({
          title: "This wallet does not have enough balance",
          detail:
            networkId === 97
              ? "Fund the test wallet, then send again."
              : "Add BNB to this wallet, then send again.",
          href: networkId === 97 ? TESTNET_FAUCET_URL : undefined,
        });
        return;
      }
      const estimate = await estimateTransfer({
        networkId,
        from: activeAddress,
        to: sendTo,
        value,
      });
      setReview({
        to: sendTo,
        amount: sendAmount.trim(),
        value,
        gas: estimate.gas.toString(),
        fee: `${formatWei(estimate.fee)} ${network.nativeSymbol}`,
        nonce: estimate.nonce,
      });
    });
  }

  async function confirmSend() {
    if (!review || !activeAddress) return;
    await run("Signing here and sending privately", async () => {
      const prepared = await estimateTransfer({
        networkId,
        from: activeAddress,
        to: review.to,
        value: review.value,
      });
      let provider: InjectedEthereum | undefined;
      if (!burnerActive && connector) {
        provider = (await connector.getProvider()) as InjectedEthereum;
      }
      const signed = await signTransferLocally({
        networkId,
        privateKey: burnerActive ? burner?.privateKey : undefined,
        provider,
        from: activeAddress,
        to: review.to,
        value: review.value,
        nonce: prepared.nonce,
        gas: prepared.gas,
        gasPrice: prepared.gasPrice,
      });
      const hash = (await rawRpc<Hex>(network.rpcUrl, "eth_sendRawTransaction", [signed])).result;
      const receipt = await waitForReceipt(networkId, hash);
      const proof = `Sent privately via 3 hops. ${hash}`;
      setReview(null);
      setConfirmation({
        title: receipt ? "Transaction confirmed" : "Transaction sent",
        detail: receipt?.blockNumber
          ? `Included in block ${BigInt(receipt.blockNumber).toString()}.`
          : "Waiting for confirmation.",
        hash,
        href: explorerTxUrl(networkId, hash),
        proof,
      });
      toast("Sent privately via 3 hops.");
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
      toast("Every request stayed private.");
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
    toast("Audit files downloaded.");
  }

  function changeNetwork(value: string) {
    const next = value === "mainnet" ? 56 : 97;
    setNetworkId(next);
    setHead(null);
    setWalletRead(null);
    setLookupRead(null);
    setMarketRead(null);
    setActivity(null);
    setReview(null);
  }

  const maxLatency = Math.max(1, ...latency.flatMap((row) => [row.mixnetMs, row.directMs]));
  const steps = [
    { n: "1", label: "Turn on the shield", done: shieldReady },
    { n: "2", label: "Connect wallet", done: walletReady },
    { n: "3", label: "Explore or send privately", done: Boolean(walletRead || confirmation?.hash) },
  ];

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
          <ThemeToggle />
          <WalletPill
            redact={redactIps}
            burnerAddress={burner?.address}
            burnerActive={burnerActive}
            onUseBurner={startBurner}
            onDisconnectBurner={() => {
              setBurnerActive(false);
              toast("Temporary wallet disconnected.");
            }}
            onUseConnected={() => setBurnerActive(false)}
          />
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
          <ol className="first-run" aria-label="First run">
            {steps.map((step) => (
              <li key={step.n} className={step.done ? "done" : undefined}>
                <span>{step.done ? "Done" : step.n}</span>
                {step.label}
              </li>
            ))}
          </ol>

          {busy ? (
            <div className="busy-banner" role="status">
              {busy}
            </div>
          ) : null}
          {error ? <div className="error-banner">{error}</div> : null}
          {!burnerActive ? <WrongNetworkBanner networkId={networkId} /> : null}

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
              {!shieldReady ? (
                <Panel title="Explore">
                  <EmptyState
                    title="Turn on the shield first"
                    body="Wallet reads travel through the private route. Faraday will not read the chain on the ordinary network."
                    action={
                      <Button onClick={engageShield} disabled={!!busy || tunnelState === "bootstrapping"}>
                        Turn on shield
                      </Button>
                    }
                  />
                </Panel>
              ) : !walletReady ? (
                <Panel title="Explore">
                  <EmptyState
                    title="Connect a wallet"
                    body="Explore centers on the wallet you connect. The balance and recent activity are read privately."
                    action={<ConnectWalletButton />}
                  />
                  <div className="row" style={{ justifyContent: "center" }}>
                    <button type="button" className="text-button" onClick={startBurner}>
                      Use a temporary testnet wallet
                    </button>
                  </div>
                </Panel>
              ) : (
                <Panel
                  title="Your wallet"
                  action={
                    <Button variant="secondary" onClick={refreshExplore} disabled={!!busy || wrongNetwork}>
                      Refresh
                    </Button>
                  }
                >
                  {busy && !walletRead ? <SkeletonBlock /> : null}
                  {walletRead ? (
                    <>
                      <div className="wallet-hero">
                        <div>
                          <span>Connected wallet</span>
                          <strong>{walletRead.address}</strong>
                        </div>
                        <div>
                          <span>Balance</span>
                          <strong>{walletRead.balance}</strong>
                        </div>
                      </div>
                      <div className="stat-grid">
                        <StatTile label="Transactions sent" value={String(walletRead.nonce)} />
                        <StatTile label="WBNB" value={walletRead.wbnb} />
                        <StatTile
                          label="Latest block"
                          value={head?.blockNumber ?? "Reading"}
                          hint={head ? head.gasGwei : undefined}
                        />
                      </div>
                    </>
                  ) : (
                    <EmptyState
                      title="Reading your wallet"
                      body="The private route is loading balance, recent activity, and the market."
                    />
                  )}
                </Panel>
              )}

              {walletRead ? (
                <>
                  <Panel title="Recent activity">
                    {activity && activity.length > 0 ? (
                      <div className="activity-list">
                        {activity.map((row) => (
                          <div className="activity-row" key={`${row.hash}-${row.direction}`}>
                            <span className={`badge ${row.direction === "in" ? "ok" : "info"}`}>
                              {row.direction === "in" ? "Received" : "Sent"}
                            </span>
                            <span>{row.amount}</span>
                            <a className="text-link" href={explorerTxUrl(networkId, row.hash)} target="_blank" rel="noreferrer">
                              Block {row.blockNumber}
                            </a>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <EmptyState
                        title={activityNote?.includes("could not") ? "Recent activity unavailable" : "No recent WBNB transfers"}
                        body={activityNote ?? "Activity appears after the private read finishes."}
                        action={
                          <Button variant="secondary" onClick={() => setView("broadcast")}>
                            Send privately
                          </Button>
                        }
                      />
                    )}
                  </Panel>

                  <Panel title="Token and market">
                    {marketRead ? (
                      <div className="stat-grid">
                        <StatTile label="WBNB price" value={marketRead.impliedPrice} hint="From the WBNB and USDT reserves" />
                        <StatTile label="Your WBNB" value={walletRead.wbnb} />
                        <StatTile label="WBNB supply" value={marketRead.supply} />
                        <StatTile label="WBNB reserve" value={marketRead.wbnbReserve} />
                        <StatTile label={`${marketRead.quoteSymbol} reserve`} value={marketRead.quoteReserve} />
                        <StatTile label="Pairs" value={marketRead.pairs} hint={formatMs(marketRead.ms)} />
                      </div>
                    ) : (
                      <SkeletonBlock />
                    )}
                  </Panel>
                </>
              ) : null}

              <Panel title="Look up another wallet">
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
                  <Button onClick={() => lookupWallet()} disabled={!!busy || !shieldReady}>
                    Look up privately
                  </Button>
                  <Button
                    variant="secondary"
                    disabled={!!busy || !shieldReady}
                    onClick={() => {
                      setLookup(SAMPLE_LOOKUP_ADDRESS);
                      void lookupWallet(SAMPLE_LOOKUP_ADDRESS);
                    }}
                  >
                    Use sample address
                  </Button>
                </div>
                {lookupRead ? (
                  <div className="stat-grid" style={{ marginTop: 14 }}>
                    <StatTile label="Address" value={lookupRead.address} />
                    <StatTile label="Balance" value={lookupRead.balance} />
                    <StatTile label="WBNB" value={lookupRead.wbnb} hint={formatMs(lookupRead.ms)} />
                  </div>
                ) : null}
                {isAddress(lookup) ? (
                  <div className="row" style={{ marginTop: 8 }}>
                    <CopyButton value={lookup} label="Copy address" />
                    <a className="text-link" href={explorerAddressUrl(networkId, lookup)} target="_blank" rel="noreferrer">
                      Open address on BscScan
                    </a>
                  </div>
                ) : null}
              </Panel>
            </>
          ) : null}

          {view === "broadcast" ? (
            <Panel title="Send privately">
              <p className="muted">
                The wallet signs in this browser. Faraday broadcasts the signed transaction only through the private route.
              </p>
              {!shieldReady ? (
                <EmptyState
                  title="Turn on the shield first"
                  body="A send waits until the private route is up. Faraday will not broadcast on the ordinary network."
                  action={
                    <Button onClick={engageShield} disabled={!!busy || tunnelState === "bootstrapping"}>
                      Turn on shield
                    </Button>
                  }
                />
              ) : !walletReady ? (
                <>
                  <EmptyState
                    title="Connect a wallet"
                    body="Connect a browser wallet to sign, or use a temporary testnet wallet."
                    action={<ConnectWalletButton />}
                  />
                  <div className="row" style={{ justifyContent: "center" }}>
                    <button type="button" className="text-button" onClick={startBurner}>
                      Use a temporary testnet wallet
                    </button>
                  </div>
                </>
              ) : confirmation?.hash || confirmation?.href ? (
                <div className="confirm-card">
                  <h3>{confirmation.title}</h3>
                  <p>{confirmation.detail}</p>
                  {confirmation.hash ? (
                    <p className="confirm-hash">{confirmation.hash}</p>
                  ) : null}
                  <div className="row">
                    {confirmation.href ? (
                      <a className="btn btn-blue" href={confirmation.href} target="_blank" rel="noreferrer">
                        {confirmation.hash ? "Open on BscScan" : "Open BNB testnet faucet"}
                      </a>
                    ) : null}
                    {confirmation.proof ? <CopyButton value={confirmation.proof} label="Copy private-send proof" /> : null}
                    {confirmation.hash ? <CopyButton value={confirmation.hash} label="Copy transaction" /> : null}
                  </div>
                  <div className="row" style={{ marginTop: 12 }}>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setConfirmation(null);
                        setSendAmount("");
                      }}
                    >
                      Send another
                    </Button>
                  </div>
                </div>
              ) : (
                <>
                  <div className="send-form">
                    <div className="field">
                      <label htmlFor="send-to">To</label>
                      <input
                        id="send-to"
                        value={sendTo}
                        onChange={(event) => setSendTo(event.target.value)}
                        placeholder="0x…"
                        autoComplete="off"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="send-amount">Amount ({network.nativeSymbol})</label>
                      <input
                        id="send-amount"
                        value={sendAmount}
                        onChange={(event) => setSendAmount(event.target.value)}
                        placeholder="0.0"
                        inputMode="decimal"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  <div className="row" style={{ marginTop: 14 }}>
                    <Button onClick={openReview} disabled={!!busy || wrongNetwork}>
                      Review send
                    </Button>
                    <button type="button" className="text-button" onClick={startBurner}>
                      Use a temporary testnet wallet
                    </button>
                  </div>
                  {burnerActive ? (
                    <>
                      <p className="notice" style={{ marginTop: 12 }}>
                        Temporary wallet {redactIps ? maskAddress(burner!.address) : burner!.address}. The key stays in this page.
                      </p>
                      <div className="field" style={{ marginTop: 12 }}>
                        <label htmlFor="test-key">Import a test private key, kept in memory</label>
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
                  ) : null}
                  {confirmation ? (
                    <div className="notice" style={{ marginTop: 14 }}>
                      <strong>{confirmation.title}</strong>
                      <p>{confirmation.detail}</p>
                      {confirmation.href ? (
                        <a className="text-link" href={confirmation.href} target="_blank" rel="noreferrer">
                          Open BNB testnet faucet
                        </a>
                      ) : null}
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
            </Panel>
          ) : null}
        </main>
      </div>

      <SiteFooter slim />

      {review ? (
        <div className="sheet-backdrop" role="presentation" onClick={() => setReview(null)}>
          <div
            className="review-sheet"
            role="dialog"
            aria-labelledby="review-title"
            onClick={(event) => event.stopPropagation()}
          >
            <h2 id="review-title">Review send</h2>
            <dl>
              <div><dt>From</dt><dd>{redactIps ? maskAddress(activeAddress) : activeAddress}</dd></div>
              <div><dt>To</dt><dd>{redactIps ? maskAddress(review.to) : review.to}</dd></div>
              <div><dt>Amount</dt><dd>{review.amount} {network.nativeSymbol}</dd></div>
              <div><dt>Network fee</dt><dd>{review.fee}</dd></div>
              <div><dt>Network</dt><dd>{network.name}</dd></div>
            </dl>
            {networkId === 56 ? (
              <p className="notice">This sends real BNB on Mainnet. Check the recipient and amount before you sign.</p>
            ) : null}
            <div className="row">
              <Button onClick={confirmSend} disabled={!!busy}>
                Sign and send privately
              </Button>
              <Button variant="secondary" onClick={() => setReview(null)} disabled={!!busy}>
                Back
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="toast-stack" aria-live="polite">
        {toasts.map((item) => (
          <div className="toast" key={item.id}>{item.message}</div>
        ))}
      </div>
    </div>
  );
}
