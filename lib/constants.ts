export const MIX_FETCH_VERSION = "3.1.2";
export const MIX_TUNNEL_VERSION = "0.3.7";

export const NYM_API_HOST = "validator.nymtech.net";
export const NYM_API_URL = "https://validator.nymtech.net";

export const BSC_MAINNET_RPC = "https://bsc-dataseed.bnbchain.org";
export const BSC_TESTNET_RPC = "https://bsc-testnet-dataseed.bnbchain.org";

export const BSC_MAINNET_HOST = "bsc-dataseed.bnbchain.org";
export const BSC_TESTNET_HOST = "bsc-testnet-dataseed.bnbchain.org";

export const ECHO_SERVICES = [
  {
    id: "ipify",
    name: "ipify",
    url: "https://api.ipify.org?format=json",
    host: "api.ipify.org",
  },
  {
    id: "icanhazip",
    name: "icanhazip",
    url: "https://icanhazip.com",
    host: "icanhazip.com",
  },
  {
    id: "amazonaws",
    name: "checkip.amazonaws.com",
    url: "https://checkip.amazonaws.com",
    host: "checkip.amazonaws.com",
  },
] as const;

export const ECHO_HOSTS = ECHO_SERVICES.map((service) => service.host);

export const ROUTED_RPC_HOSTS = [BSC_MAINNET_HOST, BSC_TESTNET_HOST] as const;

export const PERMITTED_CLEARNET_HOSTS = [
  NYM_API_HOST,
  ...ECHO_HOSTS,
] as const;

export const WBNB_MAINNET = "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c";
export const WBNB_TESTNET = "0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd";

export const PANCAKE_FACTORY_MAINNET =
  "0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73";
export const PANCAKE_FACTORY_TESTNET =
  "0x6725F303b657a9451d8BA641348b6761A6CC7a17";
export const PANCAKE_ROUTER_MAINNET =
  "0x10ED43C718714eb63d5aA57B78B54704E256024E";
export const PANCAKE_ROUTER_TESTNET =
  "0xD99D1c33F9fC3444f8101754aBC46c52416550D1";

export const TESTNET_FAUCET_URL = "https://www.bnbchain.org/en/testnet-faucet";
export const BSCSCAN_MAINNET = "https://bscscan.com";
export const BSCSCAN_TESTNET = "https://testnet.bscscan.com";

export const RPC_TIMEOUT_MS = 60_000;
export const TUNNEL_SETUP_TIMEOUT_MS = 120_000;
export const LATENCY_ITERATIONS = 5;

export type NetworkId = 56 | 97;

export type NetworkConfig = {
  id: NetworkId;
  name: string;
  shortName: string;
  rpcUrl: string;
  rpcHost: string;
  explorer: string;
  wbnb: `0x${string}`;
  pancakeFactory: `0x${string}`;
  pancakeRouter: `0x${string}`;
  nativeSymbol: string;
};

export const NETWORKS: Record<NetworkId, NetworkConfig> = {
  56: {
    id: 56,
    name: "BNB Smart Chain Mainnet",
    shortName: "BNB Mainnet (56)",
    rpcUrl: BSC_MAINNET_RPC,
    rpcHost: BSC_MAINNET_HOST,
    explorer: BSCSCAN_MAINNET,
    wbnb: WBNB_MAINNET,
    pancakeFactory: PANCAKE_FACTORY_MAINNET,
    pancakeRouter: PANCAKE_ROUTER_MAINNET,
    nativeSymbol: "BNB",
  },
  97: {
    id: 97,
    name: "BNB Smart Chain Testnet",
    shortName: "BNB Testnet (97)",
    rpcUrl: BSC_TESTNET_RPC,
    rpcHost: BSC_TESTNET_HOST,
    explorer: BSCSCAN_TESTNET,
    wbnb: WBNB_TESTNET,
    pancakeFactory: PANCAKE_FACTORY_TESTNET,
    pancakeRouter: PANCAKE_ROUTER_TESTNET,
    nativeSymbol: "tBNB",
  },
};

export const WELL_KNOWN_BALANCE_ADDRESS =
  "0x0000000000000000000000000000000000000000" as const;

export const SAMPLE_LOOKUP_ADDRESS =
  "0xF977814e90dA44bFA03b6295A0616a897441aceC" as const;

export const QUOTE_TOKENS: Record<
  NetworkId,
  { address: `0x${string}`; symbol: string }
> = {
  56: {
    address: "0x55d398326f99059fF775485246999027B3197955",
    symbol: "USDT",
  },
  97: {
    address: "0x337610d27c682E347C9cD60BD4b3b107C9d34dDd",
    symbol: "USDT",
  },
};

export function explorerTxUrl(networkId: NetworkId, hash: string): string {
  return `${NETWORKS[networkId].explorer}/tx/${hash}`;
}

export function explorerAddressUrl(
  networkId: NetworkId,
  address: string,
): string {
  return `${NETWORKS[networkId].explorer}/address/${address}`;
}
