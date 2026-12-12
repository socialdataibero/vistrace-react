"use client";

import React from "react";
import type { ChartConfig } from "@/types/nodes";
import { t } from "@/i18n";
import {
  applicableSettings,
  automaticReducer,
  withSetting,
  type ChartSettings,
  type DirectChartId,
  type SettingKey,
} from "./chartSettings";

// The «Ajustes de la gráfica» block of «Opciones»: native controls for the settings the chart type supports.
// Each change reports the next stored object (undefined when everything is back to automatic); the parent writes it.

export interface ChartSettingsFieldsProps {
  nodeId: string;
  chart: DirectChartId;
  config: ChartConfig;
  settings: ChartSettings;
  onChange: (next: ChartSettings | undefined) => void;
  fieldClass: string;
  labelClass: string;
  sectionHeadingClass: string;
}

type Choice = { value: string; label: string };

const AUTO_REDUCER_LABEL = {
  sum: "charts.settings.aggregateAutoSum",
  mean: "charts.settings.aggregateAutoMean",
  median: "charts.settings.aggregateAutoMedian",
} as const;

function aggregateLabelKey(chart: DirectChartId) {
  if (chart === "dot-comparison") return "charts.settings.aggregateDot" as const;
  if (chart === "heatmap") return "charts.settings.aggregateCell" as const;
  return "charts.settings.aggregateBar" as const;
}

export default function ChartSettingsFields({
  nodeId, chart, config, settings, onChange, fieldClass, labelClass, sectionHeadingClass,
}: ChartSettingsFieldsProps): React.ReactElement | null {
  const keys = applicableSettings(chart, { colorColumn: config.colorColumn });
  if (keys.length === 0) return null;

  const idFor = (key: SettingKey) => `vt-chart-setting-${nodeId}-${key}`;
  const change = (key: SettingKey, value: string | boolean) =>
    onChange(withSetting(settings, chart, key, value as Parameters<typeof withSetting>[3]));

  const choicesFor = (key: SettingKey): Choice[] => {
    switch (key) {
      case "xLabels":
        return [
          { value: "", label: t("charts.settings.xLabelsAuto") },
          { value: "horizontal", label: t("charts.settings.xLabelsHorizontal") },
          { value: "diagonal", label: t("charts.settings.xLabelsDiagonal") },
          { value: "vertical", label: t("charts.settings.xLabelsVertical") },
        ];
      case "order":
        return [
          { value: "", label: t("charts.settings.orderAuto") },
          { value: "desc", label: t("charts.settings.orderDesc") },
          { value: "asc", label: t("charts.settings.orderAsc") },
        ];
      case "aggregate":
        return [
          { value: "", label: t(AUTO_REDUCER_LABEL[automaticReducer(chart, config)]) },
          { value: "sum", label: t("charts.settings.reducerSum") },
          { value: "mean", label: t("charts.settings.reducerMean") },
          { value: "median", label: t("charts.settings.reducerMedian") },
          { value: "min", label: t("charts.settings.reducerMin") },
          { value: "max", label: t("charts.settings.reducerMax") },
        ];
      default:
        return [
          { value: "", label: t("charts.settings.gridAuto") },
          { value: "on", label: t("charts.settings.gridOn") },
          { value: "off", label: t("charts.settings.gridOff") },
        ];
    }
  };

  const labelFor = (key: SettingKey): string => {
    switch (key) {
      case "xLabels": return t("charts.settings.xLabels");
      case "order": return t("charts.settings.order");
      case "aggregate": return t(aggregateLabelKey(chart));
      case "grid": return t("charts.settings.grid");
      default: return t("charts.settings.showValues");
    }
  };

  const showValuesDefault = chart === "grid-cartogram";

  return (
    <div className="space-y-2">
      <div className={sectionHeadingClass}>{t("charts.settings.heading")}</div>
      {keys.map((key) => {
        if (key === "showValues") {
          return (
            <div key={key} className="flex items-center gap-1.5">
              <input
                id={idFor(key)}
                type="checkbox"
                className="h-3.5 w-3.5 accent-chosen-strong"
                checked={settings.showValues ?? showValuesDefault}
                onChange={(e) => change(key, e.target.checked)}
              />
              <label htmlFor={idFor(key)} className={labelClass}>{labelFor(key)}</label>
            </div>
          );
        }
        const stored = settings[key] as string | undefined;
        return (
          <div key={key}>
            <label htmlFor={idFor(key)} className={labelClass}>{labelFor(key)}</label>
            <select id={idFor(key)} value={stored ?? ""} onChange={(e) => change(key, e.target.value)} className={fieldClass}>
              {choicesFor(key).map((choice) => (
                <option key={choice.value} value={choice.value}>{choice.label}</option>
              ))}
            </select>
          </div>
        );
      })}
    </div>
  );
}
