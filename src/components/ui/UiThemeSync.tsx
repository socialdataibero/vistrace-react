"use client";

import { useEffect } from "react";
import { subscribeUiTheme } from "@/lib/uiTheme";

/** Every view follows a change of look made in another tab (mounted once in the root layout; renders nothing). */
export default function UiThemeSync() {
  useEffect(() => subscribeUiTheme(), []);
  return null;
}
