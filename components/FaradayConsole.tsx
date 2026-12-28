"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { isAddress, type Address, type Hex } from "viem";
import {
  LATENCY_ITERATIONS,
  NETWORKS,
  TESTNET_FAUCET_URL,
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
  customEthCall,
  prepareTransfer,
  rawRpc,
  readChainHead,
  readPancake,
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
import {
  connectInjectedWallet,
  createBurnerWallet,
  signTransferLocally,
  type BurnerWallet,
} from "@/lib/wallet";
import { documentationIp, maskAddress } from "@/lib/redact";

installLeakGuard();

function subscribeHydration() {
  return () => {};
}

type FlowStatus = {
  title: string;
  body: string;
  error?: string;
  copyValue?: string;
  href?: string;
  hrefLabel?: string;
};

function CopyButton({ value, label = "Copy" }: { value: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className="copy-btn"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          window.setTimeout(() => setCopied(false), 1200);
        } catch {
          setCopied(false);
        }
      }}
    >
      {copied ? "Copied" : label}
    </button>
  );
}

function ResultView({
  result,
  idle,
}: {
  result: FlowStatus | null;
  idle: string;
}) {
  if (!result) {
    return <div className="readout empty">{idle}</div>;
  }
  return (
    <div>
      <div className={result.error ? "readout error-readout" : "readout"}>{result.body}</div>
      <div className="result-actions">
        {result.copyValue ? <CopyButton value={result.copyValue} label="Copy value" /> : null}
        {result.href ? (
          <a className="text-link" href={result.href} target="_blank" rel="noreferrer">
            {result.hrefLabel || "Open link"}
          </a>
        ) : null}
      </div>
    </div>
  );
}

function ledClass(state: TunnelUiState): string {
  if (state === "shielded") return "led on";
  if (state === "bootstrapping") return "led boot";
  if (state === "failed" || state === "spent") return "led bad";
  return "led";
}

function stateLabel(state: TunnelUiState): string {
  if (state === "bootstrapping") return "Bootstrapping";
  if (state === "shielded") return "Shielded";
  if (state === "failed") return "Failed";
  if (state === "spent") return "Spent — reload required";
  return "Disconnected";
}

export function FaradayConsole() {
  const [networkId, setNetworkId] = useState<NetworkId>(97);
  const [tunnelState, setTunnelState] = useState<TunnelUiState>("disconnected");
  const [setupMs, setSetupMs] = useState<number | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [shareSafe, setShareSafe] = useState(true);
  const [addressInput, setAddressInput] = useState("");
  const [connected, setConnected] = useState<Address | null>(null);
  const [burner, setBurner] = useState<BurnerWallet | null>(null);
  const [directEcho, setDirectEcho] = useState<EchoResult | null>(null);
  const [mixnetEcho, setMixnetEcho] = useState<EchoResult | null>(null);
  const [flow1, setFlow1] = useState<FlowStatus | null>(null);
  const [flow2, setFlow2] = useState<FlowStatus | null>(null);
  const [flow3, setFlow3] = useState<FlowStatus | null>(null);
  const [flow4, setFlow4] = useState<FlowStatus | null>(null);
  const [customContract, setCustomContract] = useState("");
  const [customSig, setCustomSig] = useState("balanceOf(address)");
  const [customArgs, setCustomArgs] = useState("");
  const [ledger, setLedger] = useState<TrafficEvent[]>(() =>
    typeof window === "undefined" ? [] : getTrafficHistory(),
  );
  const hydrated = useSyncExternalStore(subscribeHydration, () => true, () => false);
  const [bypass, setBypass] = useState<BypassProof | null>(null);
  const [latency, setLatency] = useState<LatencyRow[]>([]);
  const [suiteLog, setSuiteLog] = useState<string>("");
  const [reportMd, setReportMd] = useState<string>("");
  const [generatedAt] = useState(() => new Date().toISOString());

  const network = NETWORKS[networkId];
  const activeAddress = (connected || burner?.address || null) as Address | null;

  useEffect(() => subscribeTraffic(() => setLedger(getTrafficHistory())), []);

  const observedAddress = activeAddress || (isAddress(addressInput) ? addressInput : null);
  const xrayAddress = observedAddress
    ? shareSafe
      ? maskAddress(observedAddress)
      : observedAddress
    : "no wallet selected";

  const reportInput = useMemo(
    () => ({
      runtime: "browser" as const,
      generatedAt,
      nodeOrUserAgent:
        typeof navigator === "undefined" ? "browser" : navigator.userAgent,
      networkLabel: network.shortName,
      tunnelSetupMs: setupMs,
      coverTraffic: "Default Poisson cover traffic ON (not disabled)",
      echoService: mixnetEcho?.service || directEcho?.service || "",
      directIp: directEcho?.ip ?? null,
      mixnetIp: mixnetEcho?.ip ?? null,
      ipsDiffer:
        directEcho && mixnetEcho ? directEcho.ip !== mixnetEcho.ip : null,
      bypass,
      latency,
      extraNotes: [
        "Nym warns that disabling cover traffic or Poisson traffic weakens anonymity. Faraday leaves both at SDK defaults.",
        "Latency mixnet samples are raw mixFetch JSON-RPC POSTs, not viem cached reads.",
        "Direct BNB RPC latency in the browser is measured by the same-origin baseline route because CSP omits the RPC hosts.",
      ],
      walletAddress: activeAddress,
      shareSafe,
      liveLedgerSummary: `${ledger.length} page-context requests classified`,
    }),
    [
      network.shortName,
      setupMs,
      mixnetEcho,
      directEcho,
      bypass,
      latency,
      activeAddress,
      shareSafe,
      ledger.length,
      generatedAt,
    ],
  );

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
    await run("Bringing the mixnet tunnel up", async () => {
      setTunnelState("bootstrapping");
      const ms = await ensureTunnel();
      setSetupMs(ms);
      setTunnelState("shielded");
    });
    if (isTunnelSpent()) setTunnelState("spent");
    else if (!getSetupMs()) setTunnelState("failed");
  }

  async function dropShield() {
    await run("Disconnecting the tunnel", async () => {
      await disconnectTunnel();
      setTunnelState("spent");
    });
  }

  async function measureIps() {
    await run("Comparing source IPs", async () => {
      const direct = await echoDirect();
      setDirectEcho(direct);
      if (tunnelState !== "shielded") await ensureTunnel().then(setSetupMs);
      setTunnelState("shielded");
      const mixnet = await echoMixnet(direct.url);
      setMixnetEcho(mixnet);
    });
  }

  async function runFlow1() {
    await run("Reading chain head over the mixnet", async () => {
      const head = await readChainHead(networkId);
      setFlow1({
        title: "Chain head",
        body: `chainId ${head.chainId}\nblock ${head.blockNumber.toString()}\ngasPrice ${head.gasPrice.toString()} wei\n${head.ms} ms via viem + mixFetch`,
        copyValue: head.blockNumber.toString(),
        href: `${network.explorer}/block/${head.blockNumber.toString()}`,
        hrefLabel: "Open block on BscScan",
      });
    });
  }

  async function runFlow2() {
    await run("Reading wallet telemetry over the mixnet", async () => {
      const target = (addressInput || activeAddress) as string;
      if (!isAddress(target)) throw new Error("Enter a valid BNB Chain address");
      const telemetry = await readWalletTelemetry(networkId, target);
      setFlow2({
        title: "Wallet telemetry",
        body: `address ${shareSafe ? maskAddress(target) : target}\nbalance ${formatWei(telemetry.balance)} ${network.nativeSymbol}\nnonce ${telemetry.nonce}\n${telemetry.ms} ms`,
        copyValue: target,
        href: `${network.explorer}/address/${target}`,
        hrefLabel: "Open address on BscScan",
      });
    });
  }

  async function runFlow3() {
    await run("Reading BNB contracts over the mixnet", async () => {
      const holder = activeAddress && isAddress(activeAddress) ? activeAddress : undefined;
      const [wbnb, pancake] = await Promise.all([
        readWbnb(networkId, holder),
        readPancake(networkId),
      ]);
      setFlow3({
        title: "Contract reads",
        body: [
          `WBNB ${wbnb.address}`,
          `${wbnb.name} (${wbnb.symbol}) decimals=${wbnb.decimals}`,
          `totalSupply ${formatWei(wbnb.totalSupply, wbnb.decimals)}`,
          wbnb.balance != null
            ? `balanceOf ${formatWei(wbnb.balance, wbnb.decimals)}`
            : "balanceOf skipped (no wallet selected)",
          `PancakeSwap factory ${pancake.factoryAddress} allPairsLength=${pancake.allPairsLength.toString()}`,
          `Router factory() ${pancake.factory}`,
          `Router WETH() ${pancake.weth}`,
          `${Math.max(wbnb.ms, pancake.ms)} ms`,
        ].join("\n"),
        copyValue: wbnb.totalSupply.toString(),
        href: `${network.explorer}/address/${wbnb.address}`,
        hrefLabel: "Open WBNB on BscScan",
      });
    });
  }

  async function runCustomCall() {
    await run("Custom eth_call over the mixnet", async () => {
      if (!isAddress(customContract)) throw new Error("Enter a valid contract address");
      const args = customArgs
        .split(",")
        .map((part) => part.trim())
        .filter(Boolean)
        .map((part) => {
          if (part === "true") return true;
          if (part === "false") return false;
          if (/^\d+$/.test(part)) return BigInt(part);
          return part;
        });
      const result = await customEthCall(
        networkId,
        customContract,
        customSig,
        args,
      );
      setFlow3({
        title: "Custom eth_call",
        body: `decoded ${JSON.stringify(result.decoded, (_, value) =>
          typeof value === "bigint" ? value.toString() : value,
        )}\nraw ${result.raw}\n${result.ms} ms`,
        copyValue: result.raw,
        href: `${network.explorer}/address/${customContract}`,
        hrefLabel: "Open contract on BscScan",
      });
    });
  }

  async function runFlow4() {
    await run("Signing locally and broadcasting over the mixnet", async () => {
      if (networkId !== 97) {
        throw new Error("Signed broadcast is enabled on BNB Testnet (97) only.");
      }
      const from = burner?.address || connected;
      if (!from) {
        throw new Error("Create a testnet burner or connect a wallet that can sign locally.");
      }
      const telemetry = await readWalletTelemetry(97, from);
      if (telemetry.balance === 0n) {
        setFlow4({
          title: "Broadcast blocked",
          body: `Burner/wallet ${shareSafe ? maskAddress(from) : from} has 0 tBNB.\nFund it at ${TESTNET_FAUCET_URL} and retry.`,
          copyValue: from,
          href: TESTNET_FAUCET_URL,
          hrefLabel: "Open BNB testnet faucet",
        });
        return;
      }
      const prepared = await prepareTransfer(97, from);
      const gas = 21000n;
      const value = 0n;
      const signed = await signTransferLocally({
        networkId: 97,
        privateKey: burner?.address === from ? burner.privateKey : undefined,
        from,
        to: from,
        value,
        nonce: prepared.nonce,
        gas,
        gasPrice: prepared.gasPrice,
      });
      const hash = (
        await rawRpc<Hex>(NETWORKS[97].rpcUrl, "eth_sendRawTransaction", [signed])
      ).result;
      const receipt = await waitForReceipt(97, hash);
      setFlow4({
        title: "Broadcast",
        body: `tx ${hash}\nreceipt ${receipt ? `status ${receipt.status} block ${receipt.blockNumber}` : "pending"}`,
        copyValue: hash,
        href: explorerTxUrl(97, hash),
        hrefLabel: "Open transaction on BscScan",
      });
    });
  }

  async function simulateLeakCore(): Promise<BypassProof> {
    let leakGuardBlocked = false;
    let leakGuardMessage = "";
    try {
      await fetch("https://bsc-dataseed.bnbchain.org", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_blockNumber",
          params: [],
        }),
      });
      leakGuardMessage = "Leak guard did not throw";
    } catch (err) {
      leakGuardBlocked = true;
      leakGuardMessage = err instanceof Error ? err.message : String(err);
    }

    let cspBlocked = false;
    let cspMessage = "";
    const native = getNativeFetch();
    try {
      await native("https://bsc-dataseed.bnbchain.org", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_blockNumber",
          params: [],
        }),
      });
      cspMessage = "Native fetch reached the RPC host";
    } catch (err) {
      cspBlocked = true;
      cspMessage = err instanceof Error ? err.message : String(err);
    }

    const proof = {
      leakGuardBlocked,
      leakGuardMessage,
      cspBlocked,
      cspMessage,
    };
    setBypass(proof);
    return proof;
  }

  async function simulateLeak() {
    await run("Simulating an accidental RPC leak", async () => {
      await simulateLeakCore();
    });
  }

  async function measureMixnetLatency(): Promise<LatencyRow[]> {
    const rpcUrl = network.rpcUrl;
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
      await rawRpc(rpcUrl, flow.method, flow.params, shieldedFetch);
      const samples: number[] = [];
      for (let i = 0; i < LATENCY_ITERATIONS; i += 1) {
        const { ms } = await rawRpc(rpcUrl, flow.method, flow.params, shieldedFetch);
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
      flows?: {
        eth_blockNumber: { median: number; samples: number[] };
        eth_gasPrice: { median: number; samples: number[] };
        wbnb_totalSupply: { median: number; samples: number[] };
      };
    };
    if (!baselineResponse.ok || !baseline.flows) {
      throw new Error(baseline.error || "Direct latency baseline failed");
    }

    const directByFlow: Record<string, { median: number; samples: number[] }> = {
      eth_blockNumber: baseline.flows.eth_blockNumber,
      eth_gasPrice: baseline.flows.eth_gasPrice,
      "WBNB totalSupply eth_call": baseline.flows.wbnb_totalSupply,
    };

    return mixnetRows.map((row) => ({
      flow: row.flow,
      mixnetMs: median(row.samples),
      directMs: directByFlow[row.flow].median,
      mixnetSamples: row.samples,
      directSamples: directByFlow[row.flow].samples,
    }));
  }

  async function runSuite() {
    await run("Running the full verification suite", async () => {
      const log: string[] = [];
      setTunnelState("bootstrapping");
      const ms = await ensureTunnel();
      setSetupMs(ms);
      setTunnelState("shielded");
      log.push(`Tunnel setup ${ms} ms`);

      const ips = await echoBoth();
      setDirectEcho(ips.direct);
      setMixnetEcho(ips.mixnet);
      log.push(
        `Echo ${ips.direct.service}: direct ${
          shareSafe ? documentationIp("direct") : ips.direct.ip
        } vs mixnet ${
          shareSafe ? documentationIp("mixnet") : ips.mixnet.ip
        } (${ips.differ ? "differ" : "SAME"})`,
      );

      const proof = await simulateLeakCore();
      log.push(
        `Bypass simulation: leak guard ${proof.leakGuardBlocked ? "blocked" : "open"}, CSP ${proof.cspBlocked ? "blocked" : "open"}`,
      );

      const rows = await measureMixnetLatency();
      setLatency(rows);
      log.push(
        rows
          .map((row) => `${row.flow}: mixnet ${row.mixnetMs} / direct ${row.directMs}`)
          .join("\n"),
      );

      const head = await readChainHead(networkId);
      log.push(`Live ${network.shortName} block ${head.blockNumber.toString()}`);
      const other: NetworkId = networkId === 56 ? 97 : 56;
      const otherHead = await readChainHead(other);
      log.push(`Live ${NETWORKS[other].shortName} block ${otherHead.blockNumber.toString()}`);

      setSuiteLog(log.join("\n"));
      const md = buildRoutingReportMarkdown({
        ...reportInput,
        tunnelSetupMs: ms,
        echoService: ips.mixnet.service,
        directIp: ips.direct.ip,
        mixnetIp: ips.mixnet.ip,
        ipsDiffer: ips.differ,
        latency: rows,
        bypass: proof,
        generatedAt: new Date().toISOString(),
      });
      setReportMd(md);
    });
  }

  function exportReports() {
    const md = reportMd || buildRoutingReportMarkdown(reportInput);
    const json = buildRoutingReportJson(reportInput);
    downloadText("ROUTING_REPORT.md", md, "text/markdown");
    downloadText(
      "routing-report.json",
      JSON.stringify(json, null, 2),
      "application/json",
    );
  }

  const directIpLabel = directEcho
    ? shareSafe
      ? documentationIp("direct")
      : directEcho.ip
    : "—";
  const mixnetIpLabel = mixnetEcho
    ? shareSafe
      ? documentationIp("mixnet")
      : mixnetEcho.ip
    : "—";
  const reportPreview = !hydrated
    ? "The four-section routing report appears after the console is ready."
    : reportMd || buildRoutingReportMarkdown(reportInput);

  return (
    <div className="shell">
      <header className="topbar">
        <div>
          <p className="kicker">Nym track · BNB Privacy Hackathon · mix-fetch 3.1.2</p>
          <h1 className="brand">Faraday</h1>
          <p className="lede">
            Fail-closed Nym mixnet RPC shield for BNB Chain — zero direct RPC leaks,
            verifiable metadata X-Ray, and automated routing reports.
          </p>
        </div>
        <div className="top-meta">
          <span className="badge shield">Cover Traffic: Default Poisson ON</span>
          <span className="badge">{network.shortName}</span>
          <span className="mono faint">{network.rpcUrl}</span>
        </div>
      </header>

      <nav className="nav" aria-label="Console sections">
        <a href="#shield">01 Shield</a>
        <a href="#xray">02 X-Ray</a>
        <a href="#console">03 BNB reads</a>
        <a href="#report">04 Routing report</a>
      </nav>

      <div className="stack">
        {busy ? (
          <div className="busy" role="status">
            <span className="spinner" />
            {busy}
          </div>
        ) : null}
        {error ? <div className="error">{error}</div> : null}

        <section className="panel" id="shield">
          <div className="panel-head">
            <h2>Nym mixnet tunnel shield</h2>
            <span className="panel-index">01 / 04</span>
          </div>
          <div className="status-strip">
            <div className="metric">
              <div className="label">Tunnel</div>
              <div className="value row">
                <span className={ledClass(tunnelState)} />
                {stateLabel(tunnelState)}
              </div>
            </div>
            <div className="metric">
              <div className="label">Setup</div>
              <div className="value">{formatMs(setupMs)}</div>
            </div>
            <div className="metric">
              <div className="label">Direct IP</div>
              <div className="value">{directIpLabel}</div>
              {directEcho ? <CopyButton value={directIpLabel} label="Copy IP" /> : null}
            </div>
            <div className="metric">
              <div className="label">Exit IP</div>
              <div className="value">{mixnetIpLabel}</div>
              {mixnetEcho ? <CopyButton value={mixnetIpLabel} label="Copy IP" /> : null}
            </div>
          </div>
          <div className="row">
            <button className="btn" onClick={engageShield} disabled={!!busy || tunnelState === "shielded" || tunnelState === "spent"}>
              Engage shield
            </button>
            <button className="btn secondary" onClick={measureIps} disabled={!!busy}>
              Compare direct vs exit IP
            </button>
            <button className="btn secondary" onClick={dropShield} disabled={!!busy || tunnelState !== "shielded"}>
              Disconnect
            </button>
            {tunnelState === "spent" ? (
              <button className="btn amber" onClick={() => window.location.reload()}>
                Reload to rebuild tunnel
              </button>
            ) : null}
            <label className="field network-field">
              <span>Active network</span>
              <select
                value={networkId}
                onChange={(event) => setNetworkId(Number(event.target.value) as NetworkId)}
              >
                <option value={97}>BNB Testnet (97)</option>
                <option value={56}>BNB Mainnet (56)</option>
              </select>
            </label>
            <label className="check row">
              <input
                type="checkbox"
                checked={shareSafe}
                onChange={(event) => setShareSafe(event.target.checked)}
              />
              Share-safe redaction
            </label>
          </div>
          <p className="notice" style={{ marginTop: 12 }}>
            Default cover traffic and Poisson traffic stay on. Nym warns that disabling them
            weakens anonymity. Faraday never sets disableCoverTraffic or disablePoissonTraffic.
          </p>
        </section>

        <section className="panel" id="xray">
          <div className="panel-head">
            <h2>Metadata-leak X-Ray and fail-closed leak test</h2>
            <span className="panel-index">02 / 04</span>
          </div>
          <div className="grid-2">
            <div className="xray clearnet">
              <span className="badge amber">Without Faraday · clearnet</span>
              <dl>
                <div>
                  <dt>Source IP</dt>
                  <dd>{directIpLabel}</dd>
                </div>
                <div>
                  <dt>Wallet</dt>
                  <dd>{xrayAddress}</dd>
                </div>
                <div>
                  <dt>What the RPC sees</dt>
                  <dd>Client IP + wallet + method + timing</dd>
                </div>
              </dl>
            </div>
            <div className="xray mixnet">
              <span className="badge shield">With Faraday · Nym mixnet</span>
              <dl>
                <div>
                  <dt>Exit IP</dt>
                  <dd>{mixnetIpLabel}</dd>
                </div>
                <div>
                  <dt>Wallet</dt>
                  <dd>{xrayAddress}</dd>
                </div>
                <div>
                  <dt>Route</dt>
                  <dd>3-hop onion-encrypted mixnet</dd>
                </div>
              </dl>
              <p className="muted" style={{ marginBottom: 0 }}>
                {directEcho && mixnetEcho
                  ? directEcho.ip !== mixnetEcho.ip
                    ? "Live check: exit IP differs from the client IP. The RPC cannot bind the wallet to the operator IP."
                    : "Live check failed: the echo service saw the same IP on both paths."
                  : "Compare IPs after the tunnel is shielded. Direct echo is a permitted clearnet baseline."}
              </p>
            </div>
          </div>

          <div className="row" style={{ marginTop: 14 }}>
            <button className="btn danger" onClick={simulateLeak} disabled={!!busy}>
              Simulate Accidental RPC Leak
            </button>
            <span className="muted">
              Direct fetch to https://bsc-dataseed.bnbchain.org. Leak guard and CSP must both refuse it.
            </span>
          </div>
          {bypass ? (
            <div className={bypass.leakGuardBlocked && bypass.cspBlocked ? "ok" : "error"} style={{ marginTop: 12 }}>
              Leak guard: {bypass.leakGuardBlocked ? "BLOCKED" : "OPEN"} — {bypass.leakGuardMessage}
              <br />
              CSP: {bypass.cspBlocked ? "BLOCKED" : "OPEN"} — {bypass.cspMessage}
            </div>
          ) : (
            <p className="muted">No leak simulation has been run in this session.</p>
          )}
          <div className="table-wrap" style={{ marginTop: 12 }}>
            <table className="ledger">
              <thead>
                <tr>
                  <th>Class</th>
                  <th>Method</th>
                  <th>Host</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {ledger.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="empty">No page-context requests recorded yet.</td>
                  </tr>
                ) : (
                  ledger.map((event) => (
                    <tr key={event.id}>
                      <td>
                        <span
                          className={`badge ${
                            event.classification === "MIXNET"
                              ? "shield"
                              : event.classification === "BLOCKED"
                                ? "crimson"
                                : "amber"
                          }`}
                        >
                          {event.classification === "CLEARNET"
                            ? "CLEARNET (Permitted)"
                            : event.classification === "BLOCKED"
                              ? "BLOCKED BYPASS"
                              : "MIXNET"}
                        </span>
                      </td>
                      <td>{event.method}</td>
                      <td>{event.host}</td>
                      <td>{event.detail}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <section className="panel" id="console">
          <div className="panel-head">
            <h2>BNB Chain live reads and local-sign broadcast</h2>
            <span className="panel-index">03 / 04</span>
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <button
              className="btn secondary"
              onClick={() =>
                run("Connecting wallet", async () => {
                  setConnected(await connectInjectedWallet());
                })
              }
              disabled={!!busy}
            >
              Connect EIP-1193 wallet
            </button>
            <button
              className="btn secondary"
              onClick={() => {
                const next = createBurnerWallet();
                setBurner(next);
                setAddressInput(next.address);
              }}
              disabled={!!busy}
            >
              Create testnet burner
            </button>
            <span className="mono">
              Active {activeAddress ? (shareSafe ? maskAddress(activeAddress) : activeAddress) : "none"}
            </span>
            {activeAddress ? <CopyButton value={activeAddress} label="Copy address" /> : null}
          </div>
          {burner ? (
            <p className="notice">
              Burner {shareSafe ? maskAddress(burner.address) : burner.address}. Fund with tBNB at{" "}
              <a href={TESTNET_FAUCET_URL} target="_blank" rel="noreferrer">
                the BNB Chain testnet faucet
              </a>
              . The private key stays in page memory and is never written to the routing report.
            </p>
          ) : (
            <p className="muted">No wallet selected. Reads can still target any address you enter.</p>
          )}

          <div className="grid-2" style={{ marginTop: 12 }}>
            <div className="subpanel">
              <h3>Flow 1 · chain head</h3>
              <button className="btn" onClick={runFlow1} disabled={!!busy}>
                eth_blockNumber + eth_gasPrice
              </button>
              <div style={{ marginTop: 10 }}>
                <ResultView result={flow1} idle="Engage the shield, then read the live chain head over mixFetch." />
              </div>
            </div>
            <div className="subpanel">
              <h3>Flow 2 · wallet telemetry</h3>
              <div className="field">
                <label>Address</label>
                <input
                  value={addressInput}
                  onChange={(event) => setAddressInput(event.target.value)}
                  placeholder="0x…"
                />
              </div>
              <button className="btn" style={{ marginTop: 8 }} onClick={runFlow2} disabled={!!busy}>
                eth_getBalance + eth_getTransactionCount
              </button>
              <div style={{ marginTop: 10 }}>
                <ResultView result={flow2} idle="Enter an address, connect a wallet, or create a testnet burner." />
              </div>
            </div>
            <div className="subpanel">
              <h3>Flow 3 · contract reads</h3>
              <button className="btn" onClick={runFlow3} disabled={!!busy}>
                WBNB + PancakeSwap V2
              </button>
              <div className="field" style={{ marginTop: 8 }}>
                <label>Custom contract</label>
                <input
                  value={customContract}
                  onChange={(event) => setCustomContract(event.target.value)}
                  placeholder={network.wbnb}
                />
              </div>
              <div className="field">
                <label>Function signature</label>
                <input value={customSig} onChange={(event) => setCustomSig(event.target.value)} />
              </div>
              <div className="field">
                <label>Args, comma-separated</label>
                <input value={customArgs} onChange={(event) => setCustomArgs(event.target.value)} />
              </div>
              <button className="btn secondary" style={{ marginTop: 8 }} onClick={runCustomCall} disabled={!!busy}>
                Custom eth_call
              </button>
              <div style={{ marginTop: 10 }}>
                <ResultView result={flow3} idle="Read WBNB totalSupply and PancakeSwap V2 over the mixnet." />
              </div>
            </div>
            <div className="subpanel">
              <h3>Flow 4 · signed broadcast</h3>
              <p className="muted">
                Testnet only. Faraday signs in the browser and broadcasts eth_sendRawTransaction
                through mixFetch. It never calls eth_sendTransaction.
              </p>
              <button className="btn" onClick={runFlow4} disabled={!!busy}>
                Sign locally and broadcast
              </button>
              <div style={{ marginTop: 10 }}>
                <ResultView result={flow4} idle="Create a funded testnet burner, then broadcast a locally signed transfer." />
              </div>
            </div>
          </div>
        </section>

        <section className="panel" id="report">
          <div className="panel-head">
            <h2>Four-section Nym routing report</h2>
            <span className="panel-index">04 / 04</span>
          </div>
          <div className="row" style={{ marginBottom: 12 }}>
            <button className="btn" onClick={runSuite} disabled={!!busy}>
              Run Full Verification Suite
            </button>
            <button className="btn secondary" onClick={exportReports} disabled={!!busy}>
              Export ROUTING_REPORT.md and routing-report.json
            </button>
            <CopyButton value={reportPreview} label="Copy report" />
          </div>
          <div className="grid-4">
            <div className="metric">
              <div className="label">Tunnel setup</div>
              <div className="value">{formatMs(setupMs)}</div>
            </div>
            <div className="metric">
              <div className="label">Direct IP</div>
              <div className="value" style={{ fontSize: 14 }}>{directIpLabel}</div>
            </div>
            <div className="metric">
              <div className="label">Mixnet IP</div>
              <div className="value" style={{ fontSize: 14 }}>{mixnetIpLabel}</div>
            </div>
            <div className="metric">
              <div className="label">Cover traffic</div>
              <div className="value" style={{ fontSize: 14 }}>Poisson ON</div>
            </div>
          </div>
          {latency.length > 0 ? (
            <div className="table-wrap" style={{ marginTop: 12 }}>
              <table className="ledger">
                <thead>
                  <tr>
                    <th>Flow</th>
                    <th>Mixnet median</th>
                    <th>Direct median</th>
                    <th>Overhead</th>
                  </tr>
                </thead>
                <tbody>
                  {latency.map((row) => (
                    <tr key={row.flow}>
                      <td>{row.flow}</td>
                      <td>{row.mixnetMs} ms</td>
                      <td>{row.directMs} ms</td>
                      <td>{row.mixnetMs - row.directMs} ms</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="muted">Latency medians appear after the verification suite measures three raw BNB RPC flows.</p>
          )}
          {suiteLog ? <div className="readout" style={{ marginTop: 12 }}>{suiteLog}</div> : null}
          <div className="report-view" style={{ marginTop: 12 }}>
            {reportPreview}
          </div>
        </section>
      </div>
      <p className="footer-note">
        Faraday hides the operator IP from BNB RPC providers. It does not hide on-chain addresses,
        amounts, or query contents. Clearnet exceptions are limited to Nym bootstrap, the entry-gateway
        WebSocket, and the optional direct IP-echo baseline.
      </p>
    </div>
  );
}
