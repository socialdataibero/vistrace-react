/** The table name the server derives from an uploaded file name, before any _2 suffix. */
export function uploadBaseName(fileName: string): string {
  const dot = fileName.lastIndexOf(".");
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  return stem.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+|_+$/g, "").toLowerCase() || "uploaded_data";
}

/** The newest table that an earlier upload of the same file name created, if any. */
export function findUploadedTwin(fileName: string, tableNames: string[]): string | null {
  const base = uploadBaseName(fileName);
  const twin = new RegExp(`^${base}(?:_\\d+)?$`, "i");
  return [...tableNames].reverse().find((name) => twin.test(name)) ?? null;
}
