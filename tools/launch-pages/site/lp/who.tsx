"use client";
/* A staff member can share a link under their own name (?by=Name). The phone number never changes. */
import { useSyncExternalStore } from "react";
import { WHO, WA } from "./types";

export const cleanName = (s: string) => s.normalize("NFC").replace(/[^\p{L}\p{M} .'’-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 40);
let cached: string | null = null;
const read = () => {
  if (cached !== null) return cached;
  let v = cleanName(new URLSearchParams(window.location.search).get("by") || "");
  try { if (v) sessionStorage.setItem("by", v); else v = cleanName(sessionStorage.getItem("by") || ""); } catch { /* private mode */ }
  v = v.length > 1 ? v : "";
  // the enquiry form sends this along, so the office knows whose link brought the client
  if (v) document.cookie = `by=${encodeURIComponent(v)}; path=/; SameSite=Strict; Secure`;
  return (cached = v);
};
const none = () => () => {};
/** The name from the link, or "" for the usual contact. */
export const useBy = () => useSyncExternalStore(none, read, () => "");
export const Who = () => <>{useBy() || WHO}</>;
export const useAsk = () => { const by = useBy(); return (text: string) => `${WA}?text=${encodeURIComponent(`Hello ${by || WHO},\n${text}`)}`; };
