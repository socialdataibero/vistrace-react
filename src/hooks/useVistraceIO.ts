import { useCallback } from "react";
import { dataStoreApi } from "@/stores/dataStore";
import { dagStoreApi } from "@/stores/dagStore";
import {
  buildSafeVistraceTitle,
  buildVistraceFile,
  parseVistraceFile,
  PersistedAppState,
  VISTRACE_FILE_EXTENSION,
} from "@/lib/persistence";
import { exportTableData, importTableData } from "@/db/duckdb";
import { sqlTableReferences } from "@/lib/sqlTables";
import { markImportedCodeUntrusted } from "@/lib/importedCode";
import { FromConfig, SQLConfig } from "@/types/nodes";

interface UseVistraceIOParams {
  title: string;
  buildCurrentPersistedState: () => PersistedAppState;
  applyPersistedState: (state: PersistedAppState) => void;
}

export function useVistraceIO({
  title,
  buildCurrentPersistedState,
  applyPersistedState,
}: UseVistraceIOParams) {
  const exportVistrace = useCallback(async () => {
    const appState = buildCurrentPersistedState();
    const referencedTables = new Set<string>();
    // Join inputs are represented by their upstream source and SQL nodes.
    for (const node of Object.values(appState.dag.nodes)) {
      if (node.type === "from") {
        referencedTables.add((node.config as FromConfig).tableName.trim().toLowerCase());
      } else if (node.type === "sql") {
        sqlTableReferences((node.config as SQLConfig).query).forEach((ref) => {
          referencedTables.add(ref.name.toLowerCase());
        });
      }
    }
    const currentTables = dataStoreApi.getState().tables.filter((table) =>
      referencedTables.has(table.name.toLowerCase())
    );
    const exportedTables = await Promise.all(
      currentTables.map(async (table) => {
        const exported = await exportTableData(table.name);
        return {
          name: table.name,
          columns: exported.columns,
          rowCount: exported.rowCount,
          rows: exported.rows,
          dataEmbedded: exported.dataEmbedded,
          fileSize: table.fileSize,
          fileType: table.fileType,
        };
      })
    );

    const file = buildVistraceFile(appState, exportedTables);
    const blob = new Blob([JSON.stringify(file, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${buildSafeVistraceTitle(title)}${VISTRACE_FILE_EXTENSION}`;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [buildCurrentPersistedState, title]);

  const importVistrace = useCallback(async (file: File) => {
    const parsed = parseVistraceFile(await file.text());
    if (!parsed) {
      throw new Error("El archivo no es valido o no tiene un formato compatible.");
    }

    // No clearAllTables: it wiped tables other workspaces use, and a failed import left the user with nothing.
    // Each table is replaced by name instead; a name owned by someone else fails before the canvas changes.
    for (const table of parsed.data.tables) {
      // Skip import if rows were not embedded (large table — data lives on server)
      if ((table as { dataEmbedded?: boolean }).dataEmbedded === false) continue;
      await importTableData(table.name, table.rows, table.columns);
    }

    const imported = new Set(parsed.data.tables.map((table) => table.name.toLowerCase()));
    dataStoreApi.setState((state) => ({
      tables: [...state.tables.filter((table) => !imported.has(table.name.toLowerCase())), ...parsed.data.tables.map((table) => ({
        name: table.name,
        columns: table.columns,
        rowCount: table.rowCount,
        fileSize: table.fileSize,
        fileType: table.fileType,
      }))],
      loading: false,
      error: null,
      columnStats: {},
    }));

    applyPersistedState(markImportedCodeUntrusted(parsed.appState));
    await dagStoreApi.getState().executeAll();
  }, [applyPersistedState]);

  return {
    exportVistrace,
    importVistrace,
  };
}
