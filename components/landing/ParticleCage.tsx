"use client";

import { useEffect, useRef } from "react";

type Point = { x: number; y: number; z: number };

function addEdge(points: Point[], a: Point, b: Point, steps: number) {
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    points.push({
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
    });
  }
}

function cagePoints(): Point[] {
  const points: Point[] = [];
  const s = 1;
  const corners: Point[] = [
    { x: -s, y: -s, z: -s },
    { x: s, y: -s, z: -s },
    { x: s, y: -s, z: s },
    { x: -s, y: -s, z: s },
    { x: -s, y: s, z: -s },
    { x: s, y: s, z: -s },
    { x: s, y: s, z: s },
    { x: -s, y: s, z: s },
  ];
  const edges: Array<[number, number]> = [
    [0, 1],
    [1, 2],
    [2, 3],
    [3, 0],
    [4, 5],
    [5, 6],
    [6, 7],
    [7, 4],
    [0, 4],
    [1, 5],
    [2, 6],
    [3, 7],
  ];
  for (const [from, to] of edges) addEdge(points, corners[from], corners[to], 28);

  for (let i = 1; i < 4; i += 1) {
    const t = -s + (2 * s * i) / 4;
    addEdge(points, { x: -s, y: t, z: -s }, { x: s, y: t, z: -s }, 18);
    addEdge(points, { x: -s, y: t, z: s }, { x: s, y: t, z: s }, 18);
    addEdge(points, { x: -s, y: -s, z: t }, { x: s, y: -s, z: t }, 18);
    addEdge(points, { x: -s, y: s, z: t }, { x: s, y: s, z: t }, 18);
    addEdge(points, { x: t, y: -s, z: -s }, { x: t, y: s, z: -s }, 18);
    addEdge(points, { x: t, y: -s, z: s }, { x: t, y: s, z: s }, 18);
  }

  for (let i = 0; i < 90; i += 1) {
    const face = i % 6;
    const u = ((i * 17) % 100) / 50 - 1;
    const v = ((i * 29) % 100) / 50 - 1;
    if (face === 0) points.push({ x: u, y: v, z: -s });
    if (face === 1) points.push({ x: u, y: v, z: s });
    if (face === 2) points.push({ x: u, y: -s, z: v });
    if (face === 3) points.push({ x: u, y: s, z: v });
    if (face === 4) points.push({ x: -s, y: u, z: v });
    if (face === 5) points.push({ x: s, y: u, z: v });
  }
  return points;
}

export function ParticleCage() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const context = canvas.getContext("2d");
    if (!context) return;

    const points = cagePoints();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    let raf = 0;

    const draw = () => {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      const ratio = Math.min(window.devicePixelRatio || 1, 2);
      if (canvas.width !== Math.floor(width * ratio) || canvas.height !== Math.floor(height * ratio)) {
        canvas.width = Math.floor(width * ratio);
        canvas.height = Math.floor(height * ratio);
      }
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, width, height);

      const yaw = reduced ? 0.62 : frame * 0.0034;
      const pitch = 0.38;
      const cy = Math.cos(yaw);
      const sy = Math.sin(yaw);
      const cp = Math.cos(pitch);
      const sp = Math.sin(pitch);
      const scale = Math.min(width, height) * 0.28;

      for (const point of points) {
        const x1 = point.x * cy - point.z * sy;
        const z1 = point.x * sy + point.z * cy;
        const y1 = point.y * cp - z1 * sp;
        const z2 = point.y * sp + z1 * cp;
        const depth = (z2 + 2.2) / 4.4;
        const px = width / 2 + x1 * scale;
        const py = height / 2 + y1 * scale;
        context.beginPath();
        context.fillStyle = `rgba(${Math.round(40 + depth * 40)}, ${Math.round(150 + depth * 50)}, 253, ${0.16 + depth * 0.78})`;
        context.arc(px, py, 0.65 + depth * 1.15, 0, Math.PI * 2);
        context.fill();
      }

      if (!reduced) {
        frame += 1;
        raf = window.requestAnimationFrame(draw);
      }
    };

    draw();
    const onResize = () => draw();
    window.addEventListener("resize", onResize);
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return <canvas ref={canvasRef} className="particle-cage" aria-hidden="true" />;
}
