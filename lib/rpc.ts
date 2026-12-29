import {
  createPublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  http,
  parseAbi,
  parseAbiItem,
  type Address,
  type Hex,
} from "viem";
import { bsc, bscTestnet } from "viem/chains";
import { NETWORKS, QUOTE_TOKENS, RPC_TIMEOUT_MS, type NetworkId } from "./constants";
import { shieldedFetch } from "./tunnel";

export type JsonRpcSuccess<T = unknown> = {
  jsonrpc: string;
  id: number;
  result: T;
};

export async function rawRpc<T = unknown>(
  rpcUrl: string,
  method: string,
  params: unknown[] = [],
  fetcher: (input: string, init?: RequestInit) => Promise<Response> = shieldedFetch,
): Promise<{ result: T; ms: number; raw: JsonRpcSuccess<T> }> {
  const started = performance.now();
  const response = await fetcher(rpcUrl, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(RPC_TIMEOUT_MS),
  });
  const ms = Math.round(performance.now() - started);
  if (!response.ok) {
    throw new Error(`RPC HTTP ${response.status} for ${method}`);
  }
  const payload = (await response.json()) as {
    result?: T;
    error?: { message?: string; code?: number };
  };
  if (payload.error) {
    throw new Error(payload.error.message || `RPC error ${payload.error.code}`);
  }
  if (!("result" in payload)) {
    throw new Error(`RPC ${method} returned no result`);
  }
  return { result: payload.result as T, ms, raw: payload as JsonRpcSuccess<T> };
}

export function createShieldedClient(networkId: NetworkId) {
  const network = NETWORKS[networkId];
  return createPublicClient({
    chain: networkId === 56 ? bsc : bscTestnet,
    transport: http(network.rpcUrl, {
      fetchFn: shieldedFetch as typeof fetch,
      timeout: RPC_TIMEOUT_MS,
    }),
  });
}

const ERC20_ABI = parseAbi([
  "function name() view returns (string)",
  "function symbol() view returns (string)",
  "function decimals() view returns (uint8)",
  "function totalSupply() view returns (uint256)",
  "function balanceOf(address owner) view returns (uint256)",
]);

const FACTORY_ABI = parseAbi([
  "function allPairsLength() view returns (uint256)",
  "function getPair(address tokenA, address tokenB) view returns (address)",
]);

const PAIR_ABI = parseAbi([
  "function token0() view returns (address)",
  "function getReserves() view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
]);

const ROUTER_ABI = parseAbi([
  "function factory() view returns (address)",
  "function WETH() view returns (address)",
]);

export async function readChainHead(networkId: NetworkId) {
  const client = createShieldedClient(networkId);
  const started = performance.now();
  const [blockNumber, gasPrice, chainId] = await Promise.all([
    client.getBlockNumber(),
    client.getGasPrice(),
    client.getChainId(),
  ]);
  return {
    blockNumber,
    gasPrice,
    chainId,
    ms: Math.round(performance.now() - started),
  };
}

export async function readWalletTelemetry(networkId: NetworkId, address: Address) {
  const client = createShieldedClient(networkId);
  const started = performance.now();
  const [balance, nonce] = await Promise.all([
    client.getBalance({ address }),
    client.getTransactionCount({ address }),
  ]);
  return {
    balance,
    nonce,
    ms: Math.round(performance.now() - started),
  };
}

export async function readWbnb(networkId: NetworkId, holder?: Address) {
  const client = createShieldedClient(networkId);
  const address = NETWORKS[networkId].wbnb;
  const started = performance.now();
  const [name, symbol, decimals, totalSupply, balance] = await Promise.all([
    client.readContract({ address, abi: ERC20_ABI, functionName: "name" }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "symbol" }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "decimals" }),
    client.readContract({ address, abi: ERC20_ABI, functionName: "totalSupply" }),
    holder
      ? client.readContract({
          address,
          abi: ERC20_ABI,
          functionName: "balanceOf",
          args: [holder],
        })
      : Promise.resolve(null),
  ]);
  return {
    address,
    name,
    symbol,
    decimals,
    totalSupply,
    balance,
    ms: Math.round(performance.now() - started),
  };
}

export async function readPancake(networkId: NetworkId) {
  const client = createShieldedClient(networkId);
  const network = NETWORKS[networkId];
  const started = performance.now();
  const [allPairsLength, factory, weth] = await Promise.all([
    client.readContract({
      address: network.pancakeFactory,
      abi: FACTORY_ABI,
      functionName: "allPairsLength",
    }),
    client.readContract({
      address: network.pancakeRouter,
      abi: ROUTER_ABI,
      functionName: "factory",
    }),
    client.readContract({
      address: network.pancakeRouter,
      abi: ROUTER_ABI,
      functionName: "WETH",
    }),
  ]);
  return {
    factoryAddress: network.pancakeFactory,
    routerAddress: network.pancakeRouter,
    allPairsLength,
    factory,
    weth,
    ms: Math.round(performance.now() - started),
  };
}

export async function readPancakeMarket(networkId: NetworkId) {
  const client = createShieldedClient(networkId);
  const network = NETWORKS[networkId];
  const quote = QUOTE_TOKENS[networkId];
  const started = performance.now();
  const pair = await client.readContract({
    address: network.pancakeFactory,
    abi: FACTORY_ABI,
    functionName: "getPair",
    args: [network.wbnb, quote.address],
  });
  if (pair === "0x0000000000000000000000000000000000000000") {
    throw new Error(`No PancakeSwap V2 WBNB/${quote.symbol} pair on this network`);
  }
  const [token0, reserves, wbnbDecimals, quoteDecimals] = await Promise.all([
    client.readContract({ address: pair, abi: PAIR_ABI, functionName: "token0" }),
    client.readContract({ address: pair, abi: PAIR_ABI, functionName: "getReserves" }),
    client.readContract({
      address: network.wbnb,
      abi: ERC20_ABI,
      functionName: "decimals",
    }),
    client.readContract({
      address: quote.address,
      abi: ERC20_ABI,
      functionName: "decimals",
    }),
  ]);
  const wbnbIsToken0 = token0.toLowerCase() === network.wbnb.toLowerCase();
  const wbnbReserve = wbnbIsToken0 ? reserves[0] : reserves[1];
  const quoteReserve = wbnbIsToken0 ? reserves[1] : reserves[0];
  const impliedPrice =
    wbnbReserve === 0n
      ? null
      : Number(
          (quoteReserve * 10n ** BigInt(wbnbDecimals) * 100_000_000n) /
            (wbnbReserve * 10n ** BigInt(quoteDecimals)),
        ) / 100_000_000;
  return {
    pair,
    quoteSymbol: quote.symbol,
    quoteAddress: quote.address,
    wbnbReserve,
    quoteReserve,
    wbnbDecimals,
    quoteDecimals,
    impliedPrice,
    ms: Math.round(performance.now() - started),
  };
}

export async function customEthCall(
  networkId: NetworkId,
  contract: Address,
  signature: string,
  args: unknown[],
) {
  const normalized = signature.startsWith("function ")
    ? signature
    : `function ${signature}`;
  const item = parseAbiItem(normalized);
  if (item.type !== "function") {
    throw new Error("Custom call must be a function signature");
  }
  const abi = [item];
  const data = encodeFunctionData({
    abi,
    functionName: item.name,
    args,
  });
  const { result, ms } = await rawRpc<Hex>(NETWORKS[networkId].rpcUrl, "eth_call", [
    { to: contract, data },
    "latest",
  ]);
  const decoded = decodeFunctionResult({
    abi,
    functionName: item.name,
    data: result,
  });
  return { data, raw: result, decoded, ms };
}

export async function estimateAndBroadcast(options: {
  networkId: NetworkId;
  from: Address;
  to: Address;
  value: bigint;
  signedRaw: Hex;
}) {
  const network = NETWORKS[options.networkId];
  const nonceHex = (
    await rawRpc<Hex>(network.rpcUrl, "eth_getTransactionCount", [
      options.from,
      "pending",
    ])
  ).result;
  const gasPrice = (await rawRpc<Hex>(network.rpcUrl, "eth_gasPrice", [])).result;
  const estimate = (
    await rawRpc<Hex>(network.rpcUrl, "eth_estimateGas", [
      {
        from: options.from,
        to: options.to,
        value: `0x${options.value.toString(16)}`,
      },
    ])
  ).result;
  const hash = (
    await rawRpc<Hex>(network.rpcUrl, "eth_sendRawTransaction", [options.signedRaw])
  ).result;
  return {
    nonce: Number(BigInt(nonceHex)),
    gasPrice: BigInt(gasPrice),
    gas: BigInt(estimate),
    hash,
  };
}

export type RecentTransfer = {
  hash: string;
  direction: "in" | "out";
  amount: string;
  blockNumber: string;
};

export async function readRecentActivity(networkId: NetworkId, address: Address) {
  const client = createShieldedClient(networkId);
  const started = performance.now();
  const latest = await client.getBlockNumber();
  const window = 400n;
  const fromBlock = latest > window ? latest - window : 0n;
  const padded = `0x${address.slice(2).toLowerCase().padStart(64, "0")}` as Hex;
  const transfer =
    "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef" as Hex;
  const wbnb = NETWORKS[networkId].wbnb;
  try {
    const rpcUrl = NETWORKS[networkId].rpcUrl;
    const range = {
      address: wbnb,
      fromBlock: `0x${fromBlock.toString(16)}`,
      toBlock: `0x${latest.toString(16)}`,
    };
    const [outgoing, incoming, decimals] = await Promise.all([
      rawRpc<Array<{ data: Hex; transactionHash: Hex; blockNumber: Hex }>>(rpcUrl, "eth_getLogs", [
        { ...range, topics: [transfer, padded] },
      ]).then((result) => result.result),
      rawRpc<Array<{ data: Hex; transactionHash: Hex; blockNumber: Hex }>>(rpcUrl, "eth_getLogs", [
        { ...range, topics: [transfer, null, padded] },
      ]).then((result) => result.result),
      client.readContract({
        address: wbnb,
        abi: ERC20_ABI,
        functionName: "decimals",
      }),
    ]);
    const rows = [
      ...outgoing.map((log) => ({ log, direction: "out" as const })),
      ...incoming.map((log) => ({ log, direction: "in" as const })),
    ]
      .sort((a, b) => Number(BigInt(b.log.blockNumber) - BigInt(a.log.blockNumber)))
      .slice(0, 8)
      .map(({ log, direction }) => {
        const raw = log.data && log.data !== "0x" ? BigInt(log.data) : 0n;
        const base = 10n ** BigInt(decimals);
        const whole = raw / base;
        const frac = (raw % base).toString().padStart(Number(decimals), "0").slice(0, 4);
        return {
          hash: log.transactionHash ?? "",
          direction,
          amount: `${whole.toString()}.${frac} WBNB`,
          blockNumber: BigInt(log.blockNumber).toString(),
        } satisfies RecentTransfer;
      });
    return {
      rows,
      fromBlock: fromBlock.toString(),
      toBlock: latest.toString(),
      unavailable: false,
      ms: Math.round(performance.now() - started),
    };
  } catch {
    return {
      rows: [] as RecentTransfer[],
      fromBlock: fromBlock.toString(),
      toBlock: latest.toString(),
      unavailable: true,
      ms: Math.round(performance.now() - started),
    };
  }
}

export async function estimateTransfer(options: {
  networkId: NetworkId;
  from: Address;
  to: Address;
  value: bigint;
}) {
  const network = NETWORKS[options.networkId];
  const [prepared, gasHex] = await Promise.all([
    prepareTransfer(options.networkId, options.from),
    rawRpc<Hex>(network.rpcUrl, "eth_estimateGas", [
      {
        from: options.from,
        to: options.to,
        value: `0x${options.value.toString(16)}`,
      },
    ]).then((result) => result.result),
  ]);
  const gas = BigInt(gasHex);
  return {
    ...prepared,
    gas,
    fee: gas * prepared.gasPrice,
  };
}

export async function prepareTransfer(networkId: NetworkId, from: Address) {
  const network = NETWORKS[networkId];
  const [nonceHex, gasPriceHex, chainIdHex] = await Promise.all([
    rawRpc<Hex>(network.rpcUrl, "eth_getTransactionCount", [from, "pending"]).then(
      (r) => r.result,
    ),
    rawRpc<Hex>(network.rpcUrl, "eth_gasPrice", []).then((r) => r.result),
    rawRpc<Hex>(network.rpcUrl, "eth_chainId", []).then((r) => r.result),
  ]);
  return {
    nonce: Number(BigInt(nonceHex)),
    gasPrice: BigInt(gasPriceHex),
    chainId: Number(BigInt(chainIdHex)),
  };
}

export async function waitForReceipt(networkId: NetworkId, hash: Hex, attempts = 20) {
  const network = NETWORKS[networkId];
  for (let i = 0; i < attempts; i += 1) {
    const { result } = await rawRpc<{
      status?: string;
      blockNumber?: string;
    } | null>(network.rpcUrl, "eth_getTransactionReceipt", [hash]);
    if (result) return result;
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return null;
}
