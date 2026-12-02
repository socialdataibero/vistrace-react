// Versions and pending operations belong to one uninterrupted login, including when a token is reused after logout.
export class CanvasPersistenceSession {
  private active = true;
  private readonly versions = new Map<string, string>();

  constructor(readonly token: string | null) {}

  invalidate(): void {
    this.active = false;
    this.versions.clear();
  }

  assertActive(): void {
    if (!this.active) throw new Error("La sesión cambió. Inicia sesión de nuevo.");
  }

  version(workspace?: string): string | undefined {
    return this.versions.get(workspace ?? "");
  }

  setVersion(workspace: string | undefined, version?: string): void {
    this.assertActive();
    if (version) this.versions.set(workspace ?? "", version);
    else this.versions.delete(workspace ?? "");
  }
}
