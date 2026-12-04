"use client";
export function PrintButton({ label }: { label: string }) {
  return <button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center rounded-full bg-tunnel px-4 text-sm font-semibold text-paper">{label}</button>;
}
