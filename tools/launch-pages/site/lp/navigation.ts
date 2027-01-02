"use client";
/* The pages here belong to the "Off-Plan" and "Secondary" parts of the main website, so its header and desk rules see those addresses. */
export * from "next/dist/client/components/navigation";
import { usePathname as real } from "next/dist/client/components/navigation";
export const usePathname = () => { const p = real() ?? "/"; return p.startsWith("/secondary") ? "/buy" : `/off-plan${p}`.replace(/\/$/, ""); };
