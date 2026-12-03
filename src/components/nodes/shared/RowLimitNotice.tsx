import { formatCount } from "@/lib/formatCount";
export default function RowLimitNotice({ shown, total }: { shown: number; total: number }) {
  const isTruncated = shown < total;
  return (
    <div role="status" className={isTruncated ? "shrink-0 border-l border-[#A84A0A] bg-[#F6F7F5] px-2 py-1 text-xs tabular-nums text-[#5A6164]" : "sr-only"}>
      {isTruncated && `Mostrando ${shown.toLocaleString("es-MX")} de ${formatCount(total, "fila", "filas")}`}
    </div>
  );
}
