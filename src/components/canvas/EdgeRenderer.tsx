"use client";

import React, { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import { DAGEdge } from "@/engine/types";
import { getInputPortOffsetPercent } from "@/lib/inputPorts";

interface Props {
  edges: DAGEdge[];
  nodes: Record<string, { type: string }>;
  nodePositions: Record<string, { x: number; y: number }>;
  connectingFrom: string | null;
  connectingMouse: { x: number; y: number };
  pan: { x: number; y: number };
  zoom: number;
  /**
   * Connections can be picked: each one gets an invisible, wider hit path. False in presentation mode, with
   * the hand tool, while a connection is drawn and while a step or frame is dragged or resized.
   */
  interactive?: boolean;
  selectedEdgeId?: string | null;
  onEdgeSelect?: (edgeId: string) => void;
  onEdgeContextMenu?: (edgeId: string, event: React.MouseEvent) => void;
  /**
   * Element where the hit paths are drawn, in their own `<svg>`. The canvas puts it after the frames layer so a
   * frame does not sit over a connection. Without it the hit paths follow the drawn ones.
   */
  hitHost?: HTMLElement | null;
}

const NODE_WIDTH = 300;
const NODE_HEIGHT = 60;
// Slate-500: 4.2:1 against the canvas background (#f0f2f5), above the 3:1 needed by graphics.
const EDGE_COLOR = "#64748b";
// Canvas units of invisible stroke around a connection that the pointer can hit.
const EDGE_HIT_WIDTH = 12;

interface NodeAnchorMetrics {
  inputs: Array<{ x: number; y: number }>;
  output: { x: number; y: number };
}

export default function EdgeRenderer({
  edges,
  nodes,
  nodePositions,
  connectingFrom,
  connectingMouse,
  pan,
  zoom,
  interactive = false,
  selectedEdgeId = null,
  onEdgeSelect,
  onEdgeContextMenu,
  hitHost = null,
}: Props) {
  const [hoveredEdgeId, setHoveredEdgeId] = useState<string | null>(null);
  // The hit paths unmount when connections stop being interactive or the connection goes away, so no mouseleave
  // would clear the hover (and an undo would bring the same id back drawn as hovered).
  if (hoveredEdgeId !== null && (!interactive || !edges.some((edge) => edge.id === hoveredEdgeId))) setHoveredEdgeId(null);
  const [nodeAnchors, setNodeAnchors] = useState<Record<string, NodeAnchorMetrics>>({});

  useLayoutEffect(() => {
    if (typeof document === "undefined") return;

    let frameId = 0;

    const measure = () => {
      const nextAnchors: Record<string, NodeAnchorMetrics> = {};
      const surfaceElement = document.querySelector(".canvas-surface") as HTMLElement | null;
      const surfaceRect = surfaceElement?.getBoundingClientRect();

      if (!surfaceRect) return;

      for (const nodeId of Object.keys(nodePositions)) {
        const nodeElement = document.querySelector(`[data-node-id="${nodeId}"]`) as HTMLElement | null;
        if (!nodeElement) continue;

        const inputPorts = Array.from(nodeElement.querySelectorAll(".port.input")) as HTMLElement[];
        const outputPort = nodeElement.querySelector(".port.output") as HTMLElement | null;
        const nodeRect = nodeElement.getBoundingClientRect();
        const defaultInputX = (nodeRect.left - surfaceRect.left) / zoom;
        const defaultOutputX = (nodeRect.right - surfaceRect.left) / zoom;
        const defaultCenterY = (nodeRect.top + nodeRect.height / 2 - surfaceRect.top) / zoom;
        const outputRect = outputPort?.getBoundingClientRect();
        const sortedInputPorts = inputPorts.sort((left, right) => {
          const leftIndex = Number(left.dataset.inputIndex ?? 0);
          const rightIndex = Number(right.dataset.inputIndex ?? 0);
          return leftIndex - rightIndex;
        });
        const inputs = sortedInputPorts.length > 0
          ? sortedInputPorts.map((inputPort) => {
              const inputRect = inputPort.getBoundingClientRect();
              return {
                x: (inputRect.left + inputRect.width / 2 - surfaceRect.left) / zoom,
                y: (inputRect.top + inputRect.height / 2 - surfaceRect.top) / zoom,
              };
            })
          : [{
              x: defaultInputX,
              y: defaultCenterY,
            }];

        nextAnchors[nodeId] = {
          inputs,
          output: {
            x: outputRect
              ? (outputRect.left + outputRect.width / 2 - surfaceRect.left) / zoom
              : defaultOutputX,
            y: outputRect
              ? (outputRect.top + outputRect.height / 2 - surfaceRect.top) / zoom
              : defaultCenterY,
          },
        };
      }

      setNodeAnchors((previous) => {
        const previousKeys = Object.keys(previous);
        const nextKeys = Object.keys(nextAnchors);

        const isSame =
          previousKeys.length === nextKeys.length &&
          nextKeys.every((nodeId) => {
            const prevAnchor = previous[nodeId];
            const nextAnchor = nextAnchors[nodeId];
            return (
              prevAnchor &&
              prevAnchor.inputs.length === nextAnchor.inputs.length &&
              prevAnchor.inputs.every((input, index) =>
                input.x === nextAnchor.inputs[index]?.x &&
                input.y === nextAnchor.inputs[index]?.y
              ) &&
              prevAnchor.output.x === nextAnchor.output.x &&
              prevAnchor.output.y === nextAnchor.output.y
            );
          });

        return isSame ? previous : nextAnchors;
      });
    };

    const scheduleMeasure = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(measure);
    };

    scheduleMeasure();

    const resizeObserver =
      typeof ResizeObserver !== "undefined" ? new ResizeObserver(scheduleMeasure) : null;

    for (const nodeId of Object.keys(nodePositions)) {
      const nodeElement = document.querySelector(`[data-node-id="${nodeId}"]`) as HTMLElement | null;
      if (nodeElement) {
        resizeObserver?.observe(nodeElement);
      }
    }

    window.addEventListener("resize", scheduleMeasure);

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver?.disconnect();
      window.removeEventListener("resize", scheduleMeasure);
    };
  }, [edges, nodePositions, connectingFrom, zoom]);

  const getNodeAnchor = (nodeId: string, side: "left" | "right", inputIndex = 0) => {
    const anchor = nodeAnchors[nodeId];
    if (anchor) {
      if (side === "right") return anchor.output;
      return anchor.inputs[inputIndex] ?? anchor.inputs[0] ?? anchor.output;
    }

    const pos = nodePositions[nodeId];
    if (!pos) return { x: 0, y: 0 };

    const fallbackNodeType = nodes[nodeId]?.type;
    const fallbackInputCount = fallbackNodeType === "join" ? 2 : 1;
    const fallbackInputY =
      pos.y + (NODE_HEIGHT * getInputPortOffsetPercent(fallbackInputCount, inputIndex)) / 100;

    return {
      x: side === "right" ? pos.x + NODE_WIDTH : pos.x,
      y: side === "right" ? pos.y + NODE_HEIGHT / 2 : fallbackInputY,
    };
  };

  const makePath = (x1: number, y1: number, x2: number, y2: number) => {
    const dx = Math.abs(x2 - x1) * 0.5;
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  };

  const svgStyle = {
    left: -5000,
    top: -5000,
    width: 10000,
    height: 10000,
    overflow: "visible",
  } as const;

  const hitLayer = interactive ? (
    <svg aria-hidden="true" focusable="false" className="pointer-events-none absolute" style={svgStyle}>
      {edges.map((edge) => {
        const from = getNodeAnchor(edge.fromNodeId, "right");
        const to = getNodeAnchor(edge.toNodeId, "left", edge.toInputIndex);
        const d = makePath(from.x + 5000, from.y + 5000, to.x + 5000, to.y + 5000);
        return (
          <path
            key={edge.id}
            d={d}
            data-edge-hit={edge.id}
            stroke="transparent"
            strokeWidth={EDGE_HIT_WIDTH}
            fill="none"
            className="cursor-pointer"
            style={{ pointerEvents: "stroke" }}
            onMouseEnter={() => setHoveredEdgeId(edge.id)}
            onMouseLeave={() => setHoveredEdgeId((current) => (current === edge.id ? null : current))}
            // A press on a connection never starts a marquee or a pan.
            onMouseDown={(event) => event.stopPropagation()}
            onClick={(event) => {
              event.stopPropagation();
              onEdgeSelect?.(edge.id);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
              onEdgeContextMenu?.(edge.id, event);
            }}
          />
        );
      })}
    </svg>
  ) : null;

  return (
    <>
      <svg
        aria-hidden="true"
        focusable="false"
        className="pointer-events-none absolute"
        style={svgStyle}
      >
        <defs>
          <marker
            id="arrowhead"
            markerWidth="10"
            markerHeight="7"
            refX="10"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" fill={EDGE_COLOR} />
          </marker>
          <marker
            id="arrowhead-hover"
            markerWidth="10"
            markerHeight="7"
            refX="10"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" className="fill-ink-secondary" />
          </marker>
          <marker
            id="arrowhead-selected"
            markerWidth="10"
            markerHeight="7"
            refX="10"
            refY="3.5"
            orient="auto"
          >
            <polygon points="0 0, 10 3.5, 0 7" className="fill-chosen-strong" />
          </marker>
        </defs>

        {/* Existing edges */}
        {edges.map((edge) => {
          const from = getNodeAnchor(edge.fromNodeId, "right");
          const to = getNodeAnchor(edge.toNodeId, "left", edge.toInputIndex);
          const d = makePath(from.x + 5000, from.y + 5000, to.x + 5000, to.y + 5000);
          const selected = interactive && selectedEdgeId === edge.id;
          const hovered = interactive && !selected && hoveredEdgeId === edge.id;
          const state = selected ? "selected" : hovered ? "hover" : "idle";
          return (
            <g key={edge.id}>
              <path
                d={d}
                data-edge-id={edge.id}
                data-edge-state={state}
                stroke={EDGE_COLOR}
                strokeWidth={selected || hovered ? 3 : 2}
                className={selected ? "stroke-chosen-strong" : hovered ? "stroke-ink-secondary" : undefined}
                fill="none"
                markerEnd={`url(#${selected ? "arrowhead-selected" : hovered ? "arrowhead-hover" : "arrowhead"})`}
              />
            </g>
          );
        })}

        {/* Active connection being drawn */}
        {connectingFrom && nodePositions[connectingFrom] && (
          <path
            d={makePath(
              getNodeAnchor(connectingFrom, "right").x + 5000,
              getNodeAnchor(connectingFrom, "right").y + 5000,
              (connectingMouse.x - pan.x) / zoom + 5000,
              (connectingMouse.y - pan.y) / zoom + 5000
            )}
            className="stroke-edge-draft"
            strokeWidth={2}
            strokeDasharray="6,3"
            fill="none"
          />
        )}
      </svg>
      {hitHost ? hitLayer && createPortal(hitLayer, hitHost) : hitLayer}
    </>
  );
}
