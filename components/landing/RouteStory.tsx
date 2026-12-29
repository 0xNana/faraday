"use client";

import { useEffect, useMemo, useRef, useState } from "react";

type Mode = "without" | "with";

type NodeId =
  | "wallet"
  | "rpc"
  | "cage"
  | "entry"
  | "mix1"
  | "mix2"
  | "mix3"
  | "exit";

const WITH_PATH: NodeId[] = ["wallet", "cage", "entry", "mix1", "mix2", "mix3", "exit", "rpc"];
const WITHOUT_PATH: NodeId[] = ["wallet", "rpc"];

const HOP_LABEL: Record<NodeId, string> = {
  wallet: "Wallet",
  rpc: "BNB Chain",
  cage: "Faraday",
  entry: "Entry",
  mix1: "Mix 1",
  mix2: "Mix 2",
  mix3: "Mix 3",
  exit: "Exit",
};

function hopDelay(seed: number, index: number) {
  const wave = Math.sin(seed * 12.9898 + index * 78.233) * 43758.5453;
  const unit = wave - Math.floor(wave);
  return 280 + Math.round(unit * 420);
}

export function RouteStory() {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const nodeRefs = useRef<Partial<Record<NodeId, HTMLDivElement | null>>>({});
  const [mode, setMode] = useState<Mode>("with");
  const [cycle, setCycle] = useState(0);
  const [reduced, setReduced] = useState(false);
  const userHeld = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    if (reduced) return;
    const timer = window.setInterval(() => {
      if (userHeld.current) return;
      setMode((current) => (current === "with" ? "without" : "with"));
      setCycle((value) => value + 1);
    }, 7200);
    return () => window.clearInterval(timer);
  }, [reduced]);

  const path = mode === "with" ? WITH_PATH : WITHOUT_PATH;
  const caption =
    mode === "with"
      ? "Your RPC sees a Nym exit, never you."
      : "Your RPC links your wallet to your IP.";

  const nodes = useMemo(() => path, [path]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!canvas || !stage) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    let raf = 0;
    let running = true;
    const started = performance.now();

    const pointFor = (id: NodeId) => {
      const node = nodeRefs.current[id];
      const dot = node?.querySelector(".route-node-dot");
      if (!dot) return null;
      const stageBox = stage.getBoundingClientRect();
      const box = dot.getBoundingClientRect();
      return {
        x: box.left - stageBox.left + box.width / 2,
        y: box.top - stageBox.top + box.height / 2,
      };
    };

    const draw = (now: number) => {
      if (!running) return;
      const width = stage.clientWidth;
      const height = stage.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
        canvas.width = Math.floor(width * ratio);
        canvas.height = Math.floor(height * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);

      const points = path.map(pointFor);
      if (points.some((point) => !point)) {
        raf = window.requestAnimationFrame(draw);
        return;
      }
      const route = points as Array<{ x: number; y: number }>;

      const drawn = mode === "without" ? jagged(route[0], route[1]) : route;
      const dark = document.documentElement.dataset.theme === "dark";
      context.lineWidth = mode === "with" ? (dark ? 2 : 2.25) : 3;
      context.lineJoin = "round";
      context.lineCap = "round";
      context.strokeStyle = mode === "with"
        ? dark
          ? "rgba(0, 145, 253, 0.85)"
          : "#0091fd"
        : dark
          ? "rgba(255, 199, 92, 0.95)"
          : "rgba(154, 107, 0, 0.95)";
      context.beginPath();
      drawn.forEach((point, index) => {
        if (index === 0) context.moveTo(point.x, point.y);
        else context.lineTo(point.x, point.y);
      });
      context.stroke();

      const elapsed = reduced ? 1800 : now - started + (mode === "with" ? 900 : 200);
      const travel = mode === "with" ? progressAlong(elapsed, cycle, true) : progressAlong(elapsed, cycle, false);

      if (mode === "with") {
        for (let i = 0; i < 16; i += 1) {
          const drift = reduced ? (i / 16) * 0.92 : ((elapsed / 4200 + i / 16) % 1);
          const cover = sample(route, drift);
          context.beginPath();
          context.fillStyle = dark ? "rgba(126, 188, 255, 0.42)" : "rgba(0, 112, 201, 0.55)";
          context.arc(cover.x, cover.y, 3.2, 0, Math.PI * 2);
          context.fill();
        }
        drawCage(context, route[1], elapsed, reduced, dark);
      }

      const packet = sample(drawn, travel);
      const identified = (mode === "without" && travel < 0.78) || (mode === "with" && travel < 0.14);
      context.beginPath();
      context.fillStyle = mode === "with" ? (dark ? "#d7ecff" : "#0070c9") : dark ? "#ffe3a3" : "#9a6b00";
      context.shadowColor = mode === "with" ? "rgba(0, 145, 253, 0.95)" : dark ? "rgba(255, 199, 92, 0.95)" : "rgba(154, 107, 0, 0.55)";
      context.shadowBlur = 18;
      context.arc(packet.x, packet.y, 7, 0, Math.PI * 2);
      context.fill();
      context.shadowBlur = 0;

      const vertical = mode === "with"
        ? Math.abs(route[0].y - route[1].y) > 28
        : Math.abs(route[0].y - route[1].y) > Math.abs(route[0].x - route[1].x);
      if (identified && !vertical) {
        const anchor = mode === "without" ? sample(drawn, 0.46) : packet;
        const labelX = Math.max(10, Math.min(anchor.x - 54, width - 118));
        const labelY = anchor.y - 28;
        context.font = "12px ui-sans-serif, system-ui, sans-serif";
        context.fillStyle = dark ? "#f2f3f8" : "#0b0b0f";
        context.fillText("Your IP + wallet", labelX, labelY);
        context.fillStyle = dark ? "rgba(242, 243, 248, 0.72)" : "rgba(11, 11, 15, 0.62)";
        context.fillText("method · timing", labelX, labelY + 14);
      }

      if (!reduced) raf = window.requestAnimationFrame(draw);
    };

    draw(performance.now());
    const onResize = () => draw(performance.now());
    const observer = new ResizeObserver(onResize);
    observer.observe(stage);
    window.addEventListener("resize", onResize);
    window.addEventListener("faraday-theme", onResize);
    return () => {
      running = false;
      window.cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener("resize", onResize);
      window.removeEventListener("faraday-theme", onResize);
    };
  }, [mode, cycle, path, reduced]);

  function choose(next: Mode) {
    userHeld.current = true;
    setMode(next);
    setCycle((value) => value + 1);
    window.setTimeout(() => {
      userHeld.current = false;
    }, 12000);
  }

  return (
    <section className="route-story" aria-label="How a request reaches BNB Chain">
      <div className="route-toggle" role="tablist" aria-label="Route comparison">
        <button
          type="button"
          role="tab"
          aria-selected={mode === "without"}
          onClick={() => choose("without")}
        >
          Without Faraday
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === "with"}
          onClick={() => choose("with")}
        >
          With Faraday
        </button>
      </div>

      <div className={`route-stage ${mode}`} ref={stageRef}>
        <canvas ref={canvasRef} className="route-canvas" aria-hidden="true" />
        <div className="route-nodes">
          {nodes.map((id) => (
            <div
              key={id}
              className={`route-node ${id}`}
              ref={(element) => {
                nodeRefs.current[id] = element;
              }}
            >
              <span className="route-node-dot" />
              <strong>{HOP_LABEL[id]}</strong>
              <em className={id === "rpc" || id === "wallet" ? undefined : "route-node-spacer"}>
                {id === "rpc"
                  ? mode === "with"
                    ? "Sees only the exit"
                    : "Sees who you are"
                  : id === "wallet"
                    ? "Your IP + wallet"
                    : "\u00a0"}
              </em>
            </div>
          ))}
        </div>
      </div>

      <p className="route-caption">{caption}</p>
      <p className="route-footnote">Cover traffic always on · Stops instead of leaking</p>
    </section>
  );
}

function progressAlong(elapsed: number, cycle: number, shielded: boolean) {
  if (!shielded) {
    const loop = elapsed % 3200;
    return Math.min(1, loop / 1600);
  }
  const delays = WITH_PATH.slice(0, -1).map((_, index) => hopDelay(cycle + 1, index));
  const total = delays.reduce((sum, delay) => sum + delay, 0) + 900;
  let cursor = elapsed % (total + 700);
  if (cursor > total) return 1;
  for (let index = 0; index < delays.length; index += 1) {
    if (cursor <= delays[index]) {
      const local = cursor / delays[index];
      return (index + local) / delays.length;
    }
    cursor -= delays[index];
  }
  return 1;
}

function jagged(from: { x: number; y: number }, to: { x: number; y: number }) {
  const points = [from];
  const vertical = Math.abs(to.y - from.y) > Math.abs(to.x - from.x);
  for (let i = 1; i < 8; i += 1) {
    const t = i / 8;
    const wobble = (i % 2 === 0 ? 1 : -1) * 8;
    points.push({
      x: from.x + (to.x - from.x) * t + (vertical ? wobble : 0),
      y: from.y + (to.y - from.y) * t + (vertical ? 0 : wobble),
    });
  }
  points.push(to);
  return points;
}

function sample(route: Array<{ x: number; y: number }>, t: number) {
  if (route.length === 1) return route[0];
  const clamped = Math.max(0, Math.min(0.999, t));
  const scaled = clamped * (route.length - 1);
  const index = Math.floor(scaled);
  const local = scaled - index;
  const from = route[index];
  const to = route[index + 1];
  return {
    x: from.x + (to.x - from.x) * local,
    y: from.y + (to.y - from.y) * local,
  };
}

function drawCage(
  context: CanvasRenderingContext2D,
  center: { x: number; y: number },
  elapsed: number,
  reduced: boolean,
  dark: boolean,
) {
  const spin = reduced ? 0.4 : elapsed * 0.0007;
  for (let i = 0; i < 42; i += 1) {
    const angle = spin + (i / 42) * Math.PI * 2;
    const radius = 20 + (i % 3) * 4;
    const x = center.x + Math.cos(angle) * radius;
    const y = center.y + Math.sin(angle * 1.15) * (radius * 0.78);
    context.beginPath();
    const alpha = dark ? 0.25 + (i % 5) * 0.1 : 0.38 + (i % 5) * 0.1;
    context.fillStyle = `rgba(0, 145, 253, ${alpha})`;
    context.arc(x, y, 1.3, 0, Math.PI * 2);
    context.fill();
  }
}
