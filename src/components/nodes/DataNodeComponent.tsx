"use client";

import React, { useState, useCallback } from "react";
import { t } from "@/i18n";
import { DAGNode } from "@/engine/types";
import { ResizeDirection } from "@/lib/canvasInteractionTypes";
import { getCanvasNodeHeight } from "@/lib/canvasLayout";
import { getInputPortCount } from "@/lib/inputPorts";
import { buildPortAlignedDownstreamNodePosition } from "@/lib/canvasPlacement";
import { getNodeKindIcon, getNodeKindLabel } from "@/lib/nodeKinds";
import { ChartConfig, ControlsConfig, FromConfig, GroupConfig, NodeConfig, NodeType } from "@/types/nodes";
import { useDagStore } from "@/stores/dagStore";
import NodeShell from "./shared/NodeShell";
import FromNodeBody from "./FromNode";
import SQLNodeBody from "./SQLNode";
import GroupNodeBody from "./GroupNode";
import JoinNodeBody from "./JoinNode";
import TableNodeBody from "./TableNode";
import DistinctNodeBody from "./DistinctNode";
import JSNodeBody from "./JSNode";
import ControlsNodeBody from "./ControlsNode";
import PresentationNodeBody from "./PresentationNodeBody";
import ChartNodeBody from "./chart/ChartNode";

interface Props {
  node: DAGNode;
  position: { x: number; y: number };
  size: { width: number; height?: number; minHeight?: number };
  isSelected: boolean;
  presentationMode?: boolean;
  onDragStart: (e: React.MouseEvent) => void;
  onPortDragStart: () => void;
  onResizeStart: (direction: ResizeDirection, e: React.MouseEvent<HTMLDivElement>) => void;
  onSelect: (e: React.MouseEvent<HTMLDivElement>) => void;
  /**
   * Selects the step when its root gets keyboard focus. Separate from `onSelect` because pointer
   * selection depends on the active tool (the hand tool pans) and keyboard selection must not.
   * Falls back to `onSelect` without modifiers.
   */
  onKeyboardSelect?: () => void;
  onDelete: () => void;
  onCopyNode?: (nodeId: string) => void;
  onDuplicateNode?: (nodeId: string) => void;
  onAddDownstreamNode?: (type: NodeType, preferredPosition?: { x: number; y: number }, config?: Partial<NodeConfig>) => string;
}

function getNodeBody(node: DAGNode, presentationMode = false, expandTablePreview = false) {
  switch (node.type) {
    case "from": return presentationMode ? <PresentationNodeBody node={node} /> : <FromNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "sql": return presentationMode ? <PresentationNodeBody node={node} /> : <SQLNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "group": return presentationMode ? <PresentationNodeBody node={node} /> : <GroupNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "join": return presentationMode ? <PresentationNodeBody node={node} /> : <JoinNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "chart": return <ChartNodeBody node={node} presentationMode={presentationMode} />;
    case "table": return presentationMode ? <PresentationNodeBody node={node} /> : <TableNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "distinct": return presentationMode ? <PresentationNodeBody node={node} /> : <DistinctNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "javascript": return presentationMode ? <PresentationNodeBody node={node} /> : <JSNodeBody node={node} expandTablePreview={expandTablePreview} />;
    case "controls": return presentationMode ? <PresentationNodeBody node={node} /> : <ControlsNodeBody node={node} expandTablePreview={expandTablePreview} />;
    default: return <div className="text-xs text-ink-muted">{t("nodes.shell.unknownType")}</div>;
  }
}

function getNodeDisplayName(node: DAGNode, presentationMode = false): string {
  if (presentationMode) {
    switch (node.type) {
      case "from":
        return (node.config as FromConfig).tableName || t("nodes.presentation.source");
      case "group": {
        const config = node.config as GroupConfig;
        const groupCount = config.groupByColumns?.length ?? 0;
        const metricCount = (config.aggregations ?? []).filter(
          (aggregation) => aggregation.function && aggregation.column
        ).length;
        if (groupCount > 0 || metricCount > 0) {
          return t("nodeTypes.types.group.label");
        }
        return t("nodes.presentation.groupedResult");
      }
      case "join":
        return t("nodes.presentation.joinedResult");
      case "chart":
        return (node.config as ChartConfig).title?.trim() || t("nodes.presentation.chart");
      case "table":
        return t("nodes.presentation.table");
      case "distinct":
        return t("nodes.presentation.uniqueRows");
      case "controls":
        return t("nodeTypes.types.controls.label");
      case "sql":
        return t("nodeTypes.types.sql.label");
      case "javascript":
        return t("nodeTypes.types.javascript.label");
      default:
        return node.type;
    }
  }

  // Display-only: generated names are never stored or compared, so they can be Spanish.
  const suffix = node.id.slice(0, 5);

  switch (node.type) {
    case "from":
      return (node.config as FromConfig).tableName || `${t("nodes.defaultNames.from")}_${suffix}`;
    case "group":
      return `${t("nodes.defaultNames.group")}_${suffix}`;
    case "join":
      return `${t("nodes.defaultNames.join")}_${suffix}`;
    case "chart":
      return `${t("nodes.defaultNames.chart")}_${suffix}`;
    case "table":
      return `${t("nodes.defaultNames.table")}_${suffix}`;
    case "distinct":
      return `${t("nodes.defaultNames.distinct")}_${suffix}`;
    case "controls": {
      const filterCount = (node.config as ControlsConfig).controls?.length ?? 0;
      return `${t(filterCount > 0 ? "nodes.defaultNames.controlsMany" : "nodes.defaultNames.controls")}_${suffix}`;
    }
    case "sql":
      return `${t("nodes.defaultNames.sql")}_${suffix}`;
    case "javascript":
      return `${t("nodes.defaultNames.javascript")}_${suffix}`;
    default:
      return `${node.type}_${suffix}`;
  }
}

export default function DataNodeComponent({
  node,
  position,
  size,
  isSelected,
  presentationMode = false,
  onDragStart,
  onPortDragStart,
  onResizeStart,
  onSelect,
  onKeyboardSelect,
  onDelete,
  onCopyNode,
  onDuplicateNode,
  onAddDownstreamNode,
}: Props) {
  const [collapsed, setCollapsed] = useState(false);
  const addEdge = useDagStore((s) => s.addEdge);
  const expandsTablePreview = Boolean(
    size.height !== undefined &&
    size.minHeight !== undefined &&
    size.height > size.minHeight
  );

  const showInputPort = node.type !== "from";
  const inputPortCount = showInputPort ? getInputPortCount(node.type) : 0;

  const handleAddDownstream = useCallback((type: NodeType, config?: Partial<NodeConfig>) => {
    if (!onAddDownstreamNode) return;
    const preferredPosition = buildPortAlignedDownstreamNodePosition({
      sourcePosition: position,
      sourceSize: {
        width: size.width,
        height: size.height ?? size.minHeight ?? getCanvasNodeHeight(node.type, node.id, {}),
      },
      targetHeight: getCanvasNodeHeight(type, "", {}),
    });
    const newNodeId = onAddDownstreamNode(type, preferredPosition, config);
    if (newNodeId && type !== "from") {
      setTimeout(() => addEdge(node.id, newNodeId), 50);
    }
  }, [onAddDownstreamNode, node.id, node.type, addEdge, position, size.height, size.minHeight, size.width]);

  // Keyboard focus on the step root selects it through the same path as a click (no modifiers, so a
  // plain single selection). A step that is already selected keeps the current selection untouched.
  const handleKeyboardFocus = useCallback(() => {
    if (presentationMode || isSelected) return;
    if (onKeyboardSelect) {
      onKeyboardSelect();
      return;
    }
    onSelect({ shiftKey: false } as React.MouseEvent<HTMLDivElement>);
  }, [presentationMode, isSelected, onKeyboardSelect, onSelect]);

  return (
    <div
      className="absolute"
      style={{
        left: position.x,
        top: position.y,
        zIndex: presentationMode ? 20 : isSelected ? 100 : 10,
        width: size.width,
        height: size.height,
        minHeight: size.minHeight,
      }}
      onClick={(e) => {
        e.stopPropagation();
        if (presentationMode) return;
        onSelect(e);
      }}
    >
      <NodeShell
        nodeType={node.type}
        nodeId={node.id}
        nodeName={getNodeDisplayName(node, presentationMode)}
        status={node.status}
        error={node.error}
        isSelected={presentationMode ? false : isSelected}
        presentationMode={presentationMode}
        onDragStart={onDragStart}
        onPortDragStart={onPortDragStart}
        onDelete={onDelete}
        onCopy={onCopyNode ? () => onCopyNode(node.id) : undefined}
        onDuplicate={onDuplicateNode ? () => onDuplicateNode(node.id) : undefined}
        onAddDownstream={presentationMode ? undefined : onAddDownstreamNode ? handleAddDownstream : undefined}
        typeLabel={getNodeKindLabel(node.type, node.config)}
        typeIcon={getNodeKindIcon(node.type, node.config)}
        showInputPort={presentationMode ? false : showInputPort}
        inputPortCount={presentationMode ? 0 : inputPortCount}
        showOutputPort={!presentationMode}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed(!collapsed)}
        onKeyboardFocus={handleKeyboardFocus}
        onResizeStart={presentationMode ? undefined : onResizeStart}
        fillParent={Boolean(size.height)}
      >
        {getNodeBody(node, presentationMode, expandsTablePreview)}
      </NodeShell>
    </div>
  );
}
