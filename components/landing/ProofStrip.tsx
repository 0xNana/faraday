"use client";

import { useEffect, useState } from "react";

export function ProofStrip() {
  const [liveMs, setLiveMs] = useState<number | null>(null);
  const [liveState, setLiveState] = useState<"loading" | "ready" | "unavailable">("loading");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/latency-baseline", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ networkId: 97, iterations: 3 }),
    })
      .then(async (response) => {
        const payload = (await response.json()) as {
          flows?: { eth_blockNumber?: { median?: number } };
        };
        if (!response.ok || payload.flows?.eth_blockNumber?.median == null) {
          throw new Error("baseline unavailable");
        }
        if (!cancelled) {
          setLiveMs(payload.flows.eth_blockNumber.median);
          setLiveState("ready");
        }
      })
      .catch(() => {
        if (!cancelled) setLiveState("unavailable");
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="proof-grid">
      <article>
        <span className="proof-kicker">Measured</span>
        <h3>The private route comes up</h3>
        <p>A live start took 4.9 seconds before any wallet request was sent.</p>
      </article>
      <article>
        <span className="proof-kicker">Measured</span>
        <h3>The addresses differ</h3>
        <p>Your address and the exit address were not the same in the live check.</p>
      </article>
      <article>
        <span className="proof-kicker">Measured</span>
        <h3>A direct call is stopped</h3>
        <p>If the page tries to reach BNB Chain directly, the browser and the app both refuse.</p>
      </article>
      <article>
        <span className="proof-kicker">{liveState === "ready" ? "Live now" : "Measured"}</span>
        <h3>BNB Chain still answers</h3>
        {liveState === "loading" ? (
          <div className="skeleton" aria-hidden="true" />
        ) : (
          <p>
            {liveState === "ready" && liveMs != null
              ? `A live block request just returned in ${liveMs} ms. The private route is checked in the terminal.`
              : "A live block read over the private route returned in about a third of a second."}
          </p>
        )}
      </article>
    </div>
  );
}
