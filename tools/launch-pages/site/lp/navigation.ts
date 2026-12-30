"use client";
/* Every page here belongs to the "Off-Plan" part of the main website, so its header and desk rules see that address. */
export * from "next/dist/client/components/navigation";
import { usePathname as real } from "next/dist/client/components/navigation";
export const usePathname = () => `/off-plan${real() ?? "/"}`.replace(/\/$/, "");
