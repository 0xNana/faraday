import {
  createWalletClient,
  custom,
  type Address,
  type Hex,
  type TransactionSerializable,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bsc, bscTestnet } from "viem/chains";
import type { NetworkId } from "./constants";

export type InjectedEthereum = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  isMetaMask?: boolean;
  isRabby?: boolean;
  isCoinbaseWallet?: boolean;
  providers?: InjectedEthereum[];
};


export type BurnerWallet = {
  privateKey: Hex;
  address: Address;
};

export function createBurnerWallet(): BurnerWallet {
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  return { privateKey, address: account.address };
}

export async function connectInjectedWallet(): Promise<Address> {
  if (!window.ethereum) {
    throw new Error("No EIP-1193 wallet found. Install MetaMask or Rabby, or use the testnet burner.");
  }
  const accounts = (await window.ethereum.request({
    method: "eth_requestAccounts",
  })) as string[];
  if (!accounts?.[0]) throw new Error("Wallet returned no account");
  return accounts[0] as Address;
}

export async function readInjectedChainId(): Promise<number | null> {
  if (!window.ethereum) return null;
  const chainId = (await window.ethereum.request({ method: "eth_chainId" })) as string;
  return Number(BigInt(chainId));
}

export async function signTransferLocally(options: {
  networkId: NetworkId;
  privateKey?: Hex;
  provider?: InjectedEthereum;
  from: Address;
  to: Address;
  value: bigint;
  nonce: number;
  gas: bigint;
  gasPrice: bigint;
}): Promise<Hex> {
  const chain = options.networkId === 56 ? bsc : bscTestnet;
  const tx: TransactionSerializable = {
    type: "legacy",
    chainId: options.networkId,
    nonce: options.nonce,
    gas: options.gas,
    gasPrice: options.gasPrice,
    to: options.to,
    value: options.value,
  };

  if (options.privateKey) {
    const account = privateKeyToAccount(options.privateKey);
    return account.signTransaction(tx);
  }

  const provider = options.provider ?? window.ethereum;
  if (!provider) {
    throw new Error("No wallet available to sign");
  }

  try {
    const signed = (await provider.request({
      method: "eth_signTransaction",
      params: [
        {
          from: options.from,
          to: options.to,
          value: `0x${options.value.toString(16)}`,
          nonce: `0x${options.nonce.toString(16)}`,
          gas: `0x${options.gas.toString(16)}`,
          gasPrice: `0x${options.gasPrice.toString(16)}`,
          chainId: `0x${options.networkId.toString(16)}`,
        },
      ],
    })) as string;
    if (typeof signed === "string" && signed.startsWith("0x")) {
      return signed as Hex;
    }
  } catch {
    // Fall through to the explicit error below.
  }

  const client = createWalletClient({
    account: options.from,
    chain,
    transport: custom(provider),
  });

  try {
    return await client.signTransaction({
      account: options.from,
      chain,
      ...tx,
    });
  } catch {
    throw new Error(
      "This wallet will not sign a raw transaction locally. Use the in-browser BNB Testnet burner so Faraday can sign in the page and broadcast only through the mixnet. Faraday never calls eth_sendTransaction, because that would let the wallet broadcast on the clearnet.",
    );
  }
}
