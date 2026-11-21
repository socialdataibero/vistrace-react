import type { IconType } from "react-icons";
import {
  LuBraces,
  LuChartColumnBig,
  LuChevronUp,
  LuCopy,
  LuCopyMinus,
  LuCopyPlus,
  LuDatabase,
  LuDatabaseZap,
  LuFileChartColumn,
  LuFileCode2,
  LuFilter,
  LuFrame,
  LuLink2,
  LuMerge,
  LuMinus,
  LuMonitorPlay,
  LuPalette,
  LuPencil,
  LuSendHorizontal,
  LuSigma,
  LuSparkles,
  LuSquarePen,
  LuTableProperties,
  LuTrash2,
  LuX,
} from "react-icons/lu";
import type { NodeType } from "@/types/nodes";

const NODE_TYPE_ICONS: Record<NodeType, IconType> = {
  from: LuDatabase,
  sql: LuFileCode2,
  group: LuSigma,
  join: LuMerge,
  chart: LuChartColumnBig,
  table: LuTableProperties,
  distinct: LuCopyMinus,
  javascript: LuBraces,
  controls: LuFilter,
};

/** Icon of the «Crear gráfica desde código» step (a chart step with `variant: "code"`). */
export const CODE_CHART_ICON: IconType = LuFileChartColumn;

export const APP_ICONS = {
  dataPanel: LuDatabaseZap,
  stylePanel: LuPalette,
  aiAssistant: LuSparkles,
  copy: LuCopy,
  duplicate: LuCopyPlus,
  delete: LuTrash2,
  link: LuLink2,
  presentationLink: LuMonitorPlay,
  frame: LuFrame,
  rename: LuPencil,
  minimize: LuMinus,
  close: LuX,
  restore: LuChevronUp,
  newConversation: LuSquarePen,
  send: LuSendHorizontal,
};

export function getNodeTypeIcon(type: string): IconType {
  return NODE_TYPE_ICONS[type as NodeType] ?? LuDatabase;
}
