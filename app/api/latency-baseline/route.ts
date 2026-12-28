import { NextResponse } from "next/server";
import {
  LATENCY_ITERATIONS,
  NETWORKS,
  WELL_KNOWN_BALANCE_ADDRESS,
  type NetworkId,
} from "@/lib/constants";
import { median } from "@/lib/stats";

export const dynamic = "force-dynamic";

type BaselineBody = {
  networkId?: number;
  iterations?: number;
};

const ALLOWED_NETWORKS = new Set([56, 97]);

async function rpc(rpcUrl: string, method: string, params: unknown[]) {
  const started = performance.now();
  const response = await fetch(rpcUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  const ms = Math.round(performance.now() - started);
  if (!response.ok) {
    throw new Error(`Direct RPC HTTP ${response.status} for ${method}`);
  }
  const payload = (await response.json()) as {
    result?: unknown;
    error?: { message?: string };
  };
  if (payload.error) {
    throw new Error(payload.error.message || `Direct RPC error for ${method}`);
  }
  return { ms, result: payload.result };
}

async function sample(
  rpcUrl: string,
  method: string,
  params: unknown[],
  iterations: number,
) {
  await rpc(rpcUrl, method, params);
  const samples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const { ms } = await rpc(rpcUrl, method, params);
    samples.push(ms);
  }
  return { samples, median: median(samples) };
}

export async function POST(request: Request) {
  let body: BaselineBody;
  try {
    body = (await request.json()) as BaselineBody;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const networkId = body.networkId;
  if (!ALLOWED_NETWORKS.has(networkId ?? -1)) {
    return NextResponse.json(
      { error: "networkId must be 56 or 97" },
      { status: 400 },
    );
  }

  const iterations = Math.min(
    7,
    Math.max(3, Number(body.iterations) || LATENCY_ITERATIONS),
  );
  const network = NETWORKS[networkId as NetworkId];
  const wbnbSupplyData = "0x18160ddd";

  try {
    const block = await sample(network.rpcUrl, "eth_blockNumber", [], iterations);
    const gas = await sample(network.rpcUrl, "eth_gasPrice", [], iterations);
    const call = await sample(
      network.rpcUrl,
      "eth_call",
      [{ to: network.wbnb, data: wbnbSupplyData }, "latest"],
      iterations,
    );
    const balance = await sample(
      network.rpcUrl,
      "eth_getBalance",
      [WELL_KNOWN_BALANCE_ADDRESS, "latest"],
      iterations,
    );

    return NextResponse.json({
      networkId,
      rpcUrl: network.rpcUrl,
      iterations,
      note: "Server-side clearnet baseline. Browser CSP blocks direct RPC from the page. These calls use public methods and the zero address, never an operator wallet.",
      flows: {
        eth_blockNumber: block,
        eth_gasPrice: gas,
        wbnb_totalSupply: call,
        eth_getBalance_zero: balance,
      },
    });
  } catch (error) {
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Baseline failed",
      },
      { status: 502 },
    );
  }
}
