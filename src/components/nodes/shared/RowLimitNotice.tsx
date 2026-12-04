import { formatCount } from "@/lib/formatCount";
export default function RowLimitNotice({ shown, total }: { shown: number; total: number }) {
  const isTruncated = shown < total;
  return (
    <div role="status" className={isTruncated ? "shrink-0 border-l border-amber-600 bg-slate-50 px-2 py-1 text-xs tabular-nums text-slate-600" : "sr-only"}>
      {isTruncated && `Mostrando ${shown.toLocaleString("es-MX")} de ${formatCount(total, "fila", "filas")}`}
    </div>
  );
}
