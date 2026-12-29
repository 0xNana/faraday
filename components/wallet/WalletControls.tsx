"use client";

import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useEffect, useRef, useState } from "react";
import { useAccount, useChainId, useDisconnect, useSwitchChain } from "wagmi";
import { NETWORKS, type NetworkId } from "@/lib/constants";
import { maskAddress } from "@/lib/redact";
import { Button } from "@/components/ui/Controls";

export function ConnectWalletButton({
  label = "Connect wallet",
  variant = "primary",
}: {
  label?: string;
  variant?: "primary" | "secondary" | "ghost";
}) {
  const { openConnectModal } = useConnectModal();
  return (
    <Button variant={variant} onClick={() => openConnectModal?.()} disabled={!openConnectModal}>
      {label}
    </Button>
  );
}

export function WalletPill({
  redact,
  burnerAddress,
  burnerActive,
  onUseBurner,
  onDisconnectBurner,
  onUseConnected,
}: {
  redact: boolean;
  burnerAddress?: string | null;
  burnerActive: boolean;
  onUseBurner: () => void;
  onDisconnectBurner: () => void;
  onUseConnected: () => void;
}) {
  const { address, isConnected, connector } = useAccount();
  const chainId = useChainId();
  const { disconnect } = useDisconnect();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onPointer(event: MouseEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    window.addEventListener("mousedown", onPointer);
    return () => window.removeEventListener("mousedown", onPointer);
  }, []);

  const activeAddress = burnerActive ? burnerAddress : address;
  if (!activeAddress) {
    return (
      <div className="wallet-entry">
        <ConnectWalletButton />
        <button type="button" className="text-button" onClick={onUseBurner}>
          Use a temporary testnet wallet
        </button>
      </div>
    );
  }

  const network =
    burnerActive || chainId === 97
      ? NETWORKS[97].shortName
      : chainId === 56
        ? NETWORKS[56].shortName
        : `Chain ${chainId}`;
  const shown = redact ? maskAddress(activeAddress) : activeAddress;

  return (
    <div className="wallet-pill-wrap" ref={root}>
      <button
        type="button"
        className="wallet-pill"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((value) => !value)}
      >
        <span className="wallet-dot" aria-hidden="true" />
        <span>{shown}</span>
        <span className="wallet-network">{burnerActive ? "Temporary testnet" : network}</span>
      </button>
      {open ? (
        <div className="wallet-menu" role="menu">
          <p>{burnerActive ? "Temporary testnet wallet" : connector?.name || "Browser wallet"}</p>
          <p className="wallet-menu-address">{shown}</p>
          {burnerActive && isConnected ? (
            <button type="button" role="menuitem" onClick={() => { onUseConnected(); setOpen(false); }}>
              Use connected wallet
            </button>
          ) : null}
          {!burnerActive ? (
            <button type="button" role="menuitem" onClick={() => { onUseBurner(); setOpen(false); }}>
              Use a temporary testnet wallet
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              if (burnerActive) onDisconnectBurner();
              else disconnect();
              setOpen(false);
            }}
          >
            Disconnect
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function WrongNetworkBanner({ networkId }: { networkId: NetworkId }) {
  const { isConnected } = useAccount();
  const chainId = useChainId();
  const { switchChain, isPending } = useSwitchChain();
  if (!isConnected || chainId === networkId) return null;
  const target = NETWORKS[networkId];
  return (
    <div className="network-banner" role="status">
      <p>
        This wallet is on chain {chainId}. Switch it to {target.name} before Faraday reads or sends.
      </p>
      <Button
        onClick={() => switchChain({ chainId: networkId })}
        disabled={isPending}
      >
        {isPending ? "Switching" : `Switch to ${target.shortName}`}
      </Button>
    </div>
  );
}
