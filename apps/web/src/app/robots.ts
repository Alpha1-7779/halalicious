import type { MetadataRoute } from "next";
import { isIndexable } from "@/lib/site";

// Generated per request so SITE_ENV set on the host (not at build time) decides the rules.
export const dynamic = "force-dynamic";

export default function robots(): MetadataRoute.Robots {
  if (!isIndexable()) {
    return { rules: { userAgent: "*", disallow: "/" } };
  }
  return { rules: { userAgent: "*", allow: "/", disallow: ["/admin", "/account"] } };
}
