import report from "@/routing-report.json";

export default function RoutingReportPage() {
  const latency = report.latency;
  return (
    <>
      <p className="kicker">Routing report</p>
      <h1>The measured route.</h1>
      <p>
        This report was generated on {report.generatedAt} with{" "}
        <code>@nymproject/mix-fetch@{report.mixFetch}</code>. Cover traffic stayed at
        the SDK default: {report.coverTraffic}. Addresses below are the share-safe
        documentation addresses from the report, not a live visitor address.
      </p>
      <div className="docs-stats">
        <div>
          <span>Tunnel setup</span>
          <strong>{report.tunnelSetupMs} ms</strong>
        </div>
        <div>
          <span>Direct address</span>
          <strong>{report.directIp}</strong>
        </div>
        <div>
          <span>Mixnet exit</span>
          <strong>{report.mixnetIp}</strong>
        </div>
        <div>
          <span>Addresses differ</span>
          <strong>{report.ipsDiffer ? "Yes" : "No"}</strong>
        </div>
      </div>
      <h2>Source address</h2>
      <p>
        The echo service was {report.echoService}. The mixnet path and the direct path
        showed different addresses. Result: {report.ipsDiffer ? "pass" : "fail"}.
      </p>
      <h2>Bypass check</h2>
      <p>
        Shielded flows opened no unexpected hosts
        {report.bypass.appUnexpectedHosts.length === 0
          ? "."
          : `: ${report.bypass.appUnexpectedHosts.join(", ")}.`}{" "}
        The intentional direct RPC probe was{" "}
        {report.bypass.probeDetected ? "detected" : "missed"}. Result:{" "}
        {report.bypass.pass ? "pass" : "fail"}.
      </p>
      <p>
        In the browser, the same guarantee is enforced by the leak guard and by a
        Content Security Policy that omits the official BNB RPC hosts.
      </p>
      <h2>Latency</h2>
      <p>Medians of five warm requests. Mixnet samples use the private route. Direct samples are the comparison baseline.</p>
      <table className="docs-table">
        <thead>
          <tr>
            <th>Flow</th>
            <th>Mixnet</th>
            <th>Direct</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Latest block</td>
            <td>{latency.eth_blockNumber.mixnet.median} ms</td>
            <td>{latency.eth_blockNumber.direct.median} ms</td>
          </tr>
          <tr>
            <td>Network fee</td>
            <td>{latency.eth_gasPrice.mixnet.median} ms</td>
            <td>{latency.eth_gasPrice.direct.median} ms</td>
          </tr>
          <tr>
            <td>WBNB supply</td>
            <td>{latency.wbnb_totalSupply.mixnet.median} ms</td>
            <td>{latency.wbnb_totalSupply.direct.median} ms</td>
          </tr>
        </tbody>
      </table>
      <h2>Live reads recorded with the report</h2>
      <ul>
        <li>Mainnet chain id {report.live.mainChainId}, block {report.live.mainBlock}.</li>
        <li>Testnet chain id {report.live.testChainId}, block {report.live.testBlock}.</li>
      </ul>
      <h2>Clearnet exceptions</h2>
      <ul>
        <li>Nym topology bootstrap at validator.nymtech.net.</li>
        <li>The entry-gateway WebSocket that carries mixnet packets.</li>
        <li>The optional direct IP echo used only for the comparison.</li>
        <li>The same-origin latency baseline, because the browser cannot time a direct RPC.</li>
      </ul>
      <p>
        The full machine-readable report is in the repository as{" "}
        <code>ROUTING_REPORT.md</code> and <code>routing-report.json</code>.
      </p>
    </>
  );
}
