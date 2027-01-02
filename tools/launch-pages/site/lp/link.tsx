"use client";
/* The main website's links, on this site: "/./x" stays here, "/off-plan" and "/buy" are this site's two lists, the rest opens the main website. */
import React from "react";
import RealLink from "next/dist/client/app-dir/link";

const MAIN = "https://www.swkpropertiesuae.com";
const NextLink = RealLink as unknown as React.ComponentType<Record<string, unknown>>;
type Props = Omit<React.AnchorHTMLAttributes<HTMLAnchorElement>, "href"> & { href: string; prefetch?: boolean; scroll?: boolean; replace?: boolean };

export const place = (href: string) =>
  href.startsWith("/./") ? href.slice(2) : href === "/off-plan" ? "/" : href === "/buy" ? "/secondary/" : href.startsWith("/") ? MAIN + href : href;

const Link = React.forwardRef<HTMLAnchorElement, Props>(function Link({ href, prefetch, scroll, replace, ...rest }, ref) {
  const to = place(String(href));
  void prefetch;
  return to.startsWith("/") ? <NextLink ref={ref} href={to} prefetch={false} scroll={scroll} replace={replace} {...rest} /> : <a ref={ref} href={to} {...rest} />;
});
export default Link;
