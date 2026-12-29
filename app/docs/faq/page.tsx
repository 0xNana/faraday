export default function FaqPage() {
  return (
    <>
      <p className="kicker">FAQ</p>
      <h1>Questions people ask before they connect.</h1>
      <h2>Which wallets work?</h2>
      <p>
        Browser wallets that inject into the page: MetaMask, Rabby, the Coinbase
        extension, and other injected wallets. Faraday does not offer WalletConnect,
        because a relay would see connection metadata.
      </p>
      <h2>Why is there a temporary testnet wallet?</h2>
      <p>
        Some browser wallets will not sign a raw transaction locally. The temporary
        testnet wallet is created in this page, kept in memory, and used only on BNB
        Testnet. Its key is never written into the audit export.
      </p>
      <h2>Does Faraday broadcast through my wallet?</h2>
      <p>
        No. The wallet signs. Faraday sends the signed transaction through the private
        route. It never calls <code>eth_sendTransaction</code>.
      </p>
      <h2>What if my wallet is on the wrong network?</h2>
      <p>
        The terminal shows a switch to BNB Testnet or BNB Mainnet. One click asks the
        wallet to change networks.
      </p>
      <h2>Can I use Mainnet?</h2>
      <p>
        Yes, for reads and for sends from a connected wallet. Review the amount before
        you sign. The temporary wallet stays on Testnet.
      </p>
      <h2>What does Faraday hide?</h2>
      <p>
        It hides your IP address from the RPC provider. It does not hide the address
        you query, the amount you send, or the transaction after it is on chain.
      </p>
      <h2>What if the private route fails?</h2>
      <p>
        Faraday stops. It does not send the request directly. Reload the page to start
        a new route after a disconnect.
      </p>
      <h2>Where can I read the measurements?</h2>
      <p>
        The <a href="/docs/routing-report">routing report</a> lists tunnel setup, the
        address comparison, the bypass check, and latency. The terminal audit runs the
        same checks live.
      </p>
    </>
  );
}
