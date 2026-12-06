"use client";
import { useEffect } from "react";

/** Marks the page as interactive once React has hydrated, so automated checks never type into a form React hasn't taken over yet. */
export function HydrationMark() {
  useEffect(() => { document.documentElement.dataset.hydrated = "1"; }, []);
  return null;
}
