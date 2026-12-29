export default function HowItWorksPage() {
  return (
    <>
      <p className="kicker">How Faraday works</p>
      <h1>Three private hops, then BNB Chain.</h1>
      <p>
        A normal wallet request goes straight from your browser to a BNB Chain RPC
        service. That service can see your IP address, and it can tie later requests
        from the same address together.
      </p>
      <p>
        Faraday wraps the request before it leaves the page. The request travels through
        three hops on the Nym mixnet. Each hop knows only the stop before it and the
        stop after it. BNB Chain receives the request from the exit, not from you.
      </p>
      <h2>The path</h2>
      <ol>
        <li>You turn on the shield. Faraday opens one private route for this page.</li>
        <li>You connect a browser wallet, or use a temporary testnet wallet.</li>
        <li>Reads of blocks, balances, tokens, and markets travel through the mixnet.</li>
        <li>A send is signed in the wallet or in the page. Faraday broadcasts only the signed transaction, and only through the mixnet.</li>
      </ol>
      <h2>Wallets</h2>
      <p>
        Faraday connects browser wallets only: MetaMask, Rabby, the Coinbase extension,
        and other injected wallets. It does not open a WalletConnect relay, and it does
        not ask for a WalletConnect project. A relay would see connection metadata, and
        that is the leak Faraday is built to avoid.
      </p>
      <p>
        The wallet signs locally. Faraday never asks the wallet to broadcast. After the
        signature, the page sends the raw transaction through the private route.
      </p>
      <h2>If the route is down</h2>
      <p>
        Faraday stops. It does not retry the same request on the ordinary network. The
        browser policy also omits the official BNB RPC hosts, so a direct call from the
        page cannot leave.
      </p>
    </>
  );
}
