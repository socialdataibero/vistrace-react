import type { IconType } from "react-icons";
import {
  LuBraces,
  LuChartColumnBig,
  LuChevronDown,
  LuChevronRight,
  LuChevronUp,
  LuCloud,
  LuCopy,
  LuCopyMinus,
  LuCopyPlus,
  LuDatabase,
  LuDatabaseZap,
  LuExternalLink,
  LuFileChartColumn,
  LuFileCode2,
  LuFilter,
  LuFrame,
  LuLink2,
  LuLock,
  LuMerge,
  LuMinus,
  LuMonitor,
  LuMonitorPlay,
  LuPalette,
  LuPencil,
  LuPlug,
  LuRefreshCw,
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
  assistantModel: LuPlug,
  providerCloud: LuCloud,
  providerLocal: LuMonitor,
  providerOther: LuPlug,
  testConnection: LuRefreshCw,
  privacyLock: LuLock,
  chevronDown: LuChevronDown,
  chevronRight: LuChevronRight,
  externalLink: LuExternalLink,
};

export function getNodeTypeIcon(type: string): IconType {
  return NODE_TYPE_ICONS[type as NodeType] ?? LuDatabase;
}
