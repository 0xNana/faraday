export default function DocsOverviewPage() {
  return (
    <>
      <p className="kicker">Docs</p>
      <h1>Faraday keeps the request private.</h1>
      <p>
        Faraday is a browser terminal for BNB Chain. It sends chain reads and signed
        transactions through a private network, so the service that answers never sees
        the address you started from.
      </p>
      <p>
        Open the <a href="/terminal">terminal</a>, turn on the shield, then connect a
        browser wallet. Signing stays in the wallet. The signed transaction leaves only
        through the private route.
      </p>
      <h2>What Faraday protects</h2>
      <p>
        Faraday hides where you are from the RPC provider. The provider still sees the
        method, the queried address, and the timing of the request. On-chain activity
        remains public, as it is on BNB Chain.
      </p>
      <h2>Where to go next</h2>
      <ul>
        <li>
          <a href="/docs/how-it-works">How Faraday works</a> — the path from your wallet
          to BNB Chain.
        </li>
        <li>
          <a href="/docs/privacy">Privacy model and threat model</a> — what is hidden,
          what is not, and what happens if the private route fails.
        </li>
        <li>
          <a href="/docs/routing-report">Routing report</a> — the measured path, source
          addresses, bypass check, and latency.
        </li>
        <li>
          <a href="/docs/faq">FAQ</a> — wallets, networks, and common questions.
        </li>
      </ul>
    </>
  );
}
