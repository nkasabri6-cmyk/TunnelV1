"use client";
export function PrintButton({ label }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className="h-11 rounded-full px-5 font-semibold ring-1 ring-line hover:ring-ink print:hidden">{label}</button>;
}
