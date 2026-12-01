"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";

export function CopyButton({ text }: { text: string }) {
  const t = useTranslations("team");
  const [done, setDone] = useState(false);
  return (
    <Button type="button" variant="quiet" size="sm" aria-live="polite"
      onClick={async () => { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 2000); }}>
      {done ? t("copied") : t("copy")}
    </Button>
  );
}
