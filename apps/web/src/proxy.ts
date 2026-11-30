import { NextResponse } from "next/server";
import { isIndexable } from "@/lib/site";

// Adds X-Robots-Tag to every page on non-production sites, so search engines
// never index test or development deployments even if robots.txt is ignored.
export function proxy() {
  const response = NextResponse.next();
  if (!isIndexable()) response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
