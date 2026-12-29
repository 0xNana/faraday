export default function PrivacyPage() {
  return (
    <>
      <p className="kicker">Privacy model & threat model</p>
      <h1>What Faraday hides, and what it does not.</h1>
      <p>
        Faraday is built for one leak: the network address your browser shows when it
        talks to BNB Chain. It is not a mixer, and it does not hide the contents of a
        request.
      </p>
      <h2>Hidden from the RPC provider</h2>
      <ul>
        <li>Your IP address, because the provider sees the mixnet exit.</li>
        <li>The easy link between requests that share that IP address.</li>
      </ul>
      <h2>Still visible</h2>
      <ul>
        <li>The RPC method, the address you look up, and the amount you send.</li>
        <li>The transaction itself, once it is on chain. BNB Chain is public.</li>
        <li>The timing of a request, within the delay of the private route.</li>
      </ul>
      <h2>Who else sees something</h2>
      <ul>
        <li>
          The Nym validator is contacted on the ordinary network so the client can learn
          the mixnet topology. That bootstrap does not carry BNB Chain requests.
        </li>
        <li>
          The entry gateway sees your IP address and carries mixnet packets. It does not
          see the RPC destination inside those packets.
        </li>
        <li>
          A wallet extension may make its own network calls. Faraday cannot see those
          sockets. Faraday itself never asks the wallet to broadcast a transaction.
        </li>
        <li>
          An optional direct address check contacts a public IP echo service so you can
          compare the address BNB Chain would have seen without the shield.
        </li>
      </ul>
      <h2>Fail-closed guarantee</h2>
      <p>
        If the private route is unavailable, Faraday stops. It never falls back to a
        direct BNB Chain request. Two controls enforce that:
      </p>
      <ul>
        <li>
          The page leak guard rejects <code>fetch</code> and <code>XMLHttpRequest</code>{" "}
          calls to hosts outside the allow-list, including both official BNB RPC hosts.
        </li>
        <li>
          The browser Content Security Policy omits those RPC hosts from{" "}
          <code>connect-src</code>, so even a native request is blocked.
        </li>
      </ul>
      <p>
        After you disconnect the shield, the page asks you to reload before a new route
        can start. A spent tunnel is not reused.
      </p>
      <h2>Wallet metadata</h2>
      <p>
        Wallet connection stays in the browser extension. Faraday does not load
        WalletConnect or Reown, and it does not configure a relay or a project id.
        Chain reads made after connection still go through the mixnet transport. The
        page does not call the BNB RPC hosts directly.
      </p>
      <h2>Limits of the guard</h2>
      <p>
        The leak guard covers this page’s <code>fetch</code> and{" "}
        <code>XMLHttpRequest</code>. It does not cover iframes, <code>sendBeacon</code>,
        images, scripts, or a wallet extension’s own sockets. Faraday uses none of those
        channels for BNB Chain RPC.
      </p>
    </>
  );
}
