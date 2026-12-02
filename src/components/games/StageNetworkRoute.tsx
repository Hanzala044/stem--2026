import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, RotateCcw, Send, Undo2 } from 'lucide-react';
import type { PlayerPuzzle, SubmitAnswerResponse } from '../../types/game';

interface GraphNode {
  id: string;
  x: number;
  y: number;
}

interface GraphEdge {
  from: string;
  to: string;
  weight: number;
  blocked?: boolean;
}

interface StageNetworkRouteProps {
  puzzle: PlayerPuzzle;
  submitting: boolean;
  onSubmit: (answer: Record<string, unknown>) => Promise<SubmitAnswerResponse | null>;
}

/**
 * Vault 1B & Vault 2A — Interactive SVG Shortest-Path Race Track.
 * Supports Piranha-blocked edges and mandatory Pit-Stop Relay nodes.
 */
export const StageNetworkRoute: React.FC<StageNetworkRouteProps> = ({
  puzzle,
  submitting,
  onSubmit,
}) => {
  const payload = puzzle.public_payload;
  const startId = String(payload.start ?? 'S');
  const endId = String(payload.end ?? 'T');
  const relayId = (payload.relay as string | null | undefined) ?? null;
  const nodes = useMemo(() => (payload.nodes as GraphNode[]) ?? [], [payload.nodes]);
  const edges = useMemo(() => (payload.edges as GraphEdge[]) ?? [], [payload.edges]);

  const [path, setPath] = useState<string[]>([startId]);

  useEffect(() => {
    setPath([startId]);
  }, [puzzle.question_id, startId]);

  const nodeMap = useMemo(() => {
    const map = new Map<string, GraphNode>();
    nodes.forEach((n) => map.set(n.id, n));
    return map;
  }, [nodes]);

  const findOpenEdge = (u: string, v: string): GraphEdge | undefined =>
    edges.find(
      (e) =>
        !e.blocked &&
        ((e.from === u && e.to === v) || (e.from === v && e.to === u))
    );

  const currentNode = path[path.length - 1];

  const reachableNeighbors = useMemo(() => {
    const set = new Set<string>();
    edges.forEach((e) => {
      if (e.blocked) return;
      if (e.from === currentNode && !path.includes(e.to)) set.add(e.to);
      if (e.to === currentNode && !path.includes(e.from)) set.add(e.from);
    });
    return set;
  }, [edges, currentNode, path]);

  const totalCost = useMemo(() => {
    let sum = 0;
    for (let i = 0; i < path.length - 1; i++) {
      const edge = findOpenEdge(path[i], path[i + 1]);
      if (edge) sum += edge.weight;
    }
    return sum;
  }, [path, edges]);

  const isComplete = currentNode === endId;
  const visitedRelay = !relayId || path.includes(relayId);

  const handleNodeClick = (nodeId: string) => {
    if (submitting) return;
    // Allow clicking the second-to-last node to step back
    if (path.length > 1 && path[path.length - 2] === nodeId) {
      setPath((prev) => prev.slice(0, -1));
      return;
    }
    if (isComplete) return;
    if (reachableNeighbors.has(nodeId)) {
      setPath((prev) => [...prev, nodeId]);
    }
  };

  const isEdgeSelected = (e: GraphEdge): boolean => {
    for (let i = 0; i < path.length - 1; i++) {
      const u = path[i];
      const v = path[i + 1];
      if ((e.from === u && e.to === v) || (e.from === v && e.to === u)) {
        return true;
      }
    }
    return false;
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold tracking-wider text-amber-700 uppercase">
            {puzzle.vault === 1 ? 'Vault 1B · Warm-Up Routing' : 'Vault 2A · Nitro Routing Pro'} ·{' '}
            {puzzle.max_points} pts
          </p>
          <h2 className="mt-1 text-2xl font-extrabold text-slate-900">
            {String(payload.title ?? 'Shortest Path Circuit')}
          </h2>
          <p className="mt-1 text-sm text-slate-600">{String(payload.prompt ?? '')}</p>
        </div>

        <div className="flex items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-2.5 text-xs font-bold">
          <div>
            <span className="block text-[10px] text-slate-500">ROUTE COST</span>
            <span className="font-mono text-xl font-black tabular-nums text-slate-900">
              {totalCost}
            </span>
          </div>
          {relayId && (
            <div className="border-l border-slate-200 pl-4">
              <span className="block text-[10px] text-slate-500">PIT RELAY {relayId}</span>
              <span
                className={`font-mono text-sm font-black ${
                  visitedRelay ? 'text-emerald-700' : 'text-amber-700'
                }`}
              >
                {visitedRelay ? 'CLEARED' : 'REQUIRED'}
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Interactive SVG Race Track Graph */}
      <div className="overflow-hidden rounded-2xl border-2 border-slate-900 bg-slate-950 p-3">
        <svg viewBox="0 0 630 320" className="h-[300px] w-full select-none">
          {/* Subtle Track Grid */}
          <defs>
            <pattern id="trackDots" width="24" height="24" patternUnits="userSpaceOnUse">
              <circle cx="2" cy="2" r="1" fill="#334155" opacity="0.45" />
            </pattern>
          </defs>
          <rect width="630" height="320" fill="url(#trackDots)" />

          {/* Edges */}
          {edges.map((edge, idx) => {
            const a = nodeMap.get(edge.from);
            const b = nodeMap.get(edge.to);
            if (!a || !b) return null;
            const selected = isEdgeSelected(edge);
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;

            return (
              <g key={`${edge.from}-${edge.to}-${idx}`}>
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={
                    edge.blocked
                      ? '#E11D48'
                      : selected
                        ? '#10B981'
                        : '#475569'
                  }
                  strokeWidth={selected ? 6 : edge.blocked ? 4 : 3.5}
                  strokeDasharray={edge.blocked ? '8 6' : undefined}
                  strokeLinecap="round"
                  opacity={edge.blocked ? 0.8 : 1}
                />

                {/* Edge Weight Label or Piranha Block Marker */}
                <circle
                  cx={mx}
                  cy={my}
                  r={14}
                  fill={edge.blocked ? '#881337' : selected ? '#065F46' : '#0F172A'}
                  stroke={edge.blocked ? '#FB7185' : selected ? '#34D399' : '#64748B'}
                  strokeWidth="2"
                />
                <text
                  x={mx}
                  y={my + 4.5}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="12"
                  fontWeight="800"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {edge.blocked ? '✕' : edge.weight}
                </text>
              </g>
            );
          })}

          {/* Nodes */}
          {nodes.map((node) => {
            const inPath = path.includes(node.id);
            const isCurrent = node.id === currentNode;
            const isReachable = !isComplete && reachableNeighbors.has(node.id);
            const isStart = node.id === startId;
            const isEnd = node.id === endId;
            const isRelay = node.id === relayId;

            return (
              <g
                key={node.id}
                onClick={() => handleNodeClick(node.id)}
                className={isReachable || isCurrent ? 'cursor-pointer' : 'cursor-default'}
              >
                {/* Relay Halo */}
                {isRelay && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={30}
                    fill="none"
                    stroke="#FACC15"
                    strokeWidth="3"
                    strokeDasharray="6 4"
                  />
                )}

                {/* Reachable Highlight Ring */}
                {isReachable && (
                  <circle
                    cx={node.x}
                    cy={node.y}
                    r={26}
                    fill="rgba(56, 189, 248, 0.18)"
                    stroke="#38BDF8"
                    strokeWidth="2.5"
                  />
                )}

                <circle
                  cx={node.x}
                  cy={node.y}
                  r={21}
                  fill={
                    isStart
                      ? '#0284C7'
                      : isEnd
                        ? '#E11D48'
                        : inPath
                          ? '#10B981'
                          : isRelay
                            ? '#D97706'
                            : '#1E293B'
                  }
                  stroke={isCurrent ? '#FDE047' : '#FFFFFF'}
                  strokeWidth={isCurrent ? 3.5 : 2}
                />

                <text
                  x={node.x}
                  y={node.y + 5}
                  textAnchor="middle"
                  fill="#FFFFFF"
                  fontSize="15"
                  fontWeight="900"
                  fontFamily="JetBrains Mono, monospace"
                >
                  {node.id}
                </text>

                {(isStart || isEnd || isRelay) && (
                  <text
                    x={node.x}
                    y={node.y + 38}
                    textAnchor="middle"
                    fill={isRelay ? '#FDE047' : '#CBD5E1'}
                    fontSize="10"
                    fontWeight="800"
                    fontFamily="Plus Jakarta Sans, sans-serif"
                  >
                    {isStart ? 'START' : isEnd ? 'FINISH' : 'PIT RELAY'}
                  </text>
                )}
              </g>
            );
          })}
        </svg>
      </div>

      {/* Path Summary & Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
          <span>Active Path:</span>
          <span className="font-mono text-sm font-black text-slate-900">
            {path.join(' → ')}
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={path.length <= 1 || submitting}
            onClick={() => setPath((prev) => prev.slice(0, -1))}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
          >
            <Undo2 className="h-4 w-4" />
            <span>Undo</span>
          </button>
          <button
            type="button"
            disabled={path.length <= 1 || submitting}
            onClick={() => setPath([startId])}
            className="inline-flex h-11 items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-45 whitespace-nowrap"
          >
            <RotateCcw className="h-4 w-4" />
            <span>Clear</span>
          </button>
          <button
            type="button"
            disabled={!isComplete || submitting}
            onClick={() => void onSubmit({ path })}
            className="inline-flex h-11 items-center gap-2 rounded-xl bg-emerald-600 px-6 text-sm font-extrabold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-45 whitespace-nowrap"
          >
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            <span>Send Packet</span>
          </button>
        </div>
      </div>
    </div>
  );
};
