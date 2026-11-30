"use client";

import { useEffect } from "react";

export function RememberLocation({ cookieName, locationId }: { cookieName: string; locationId: string }) {
  useEffect(() => {
    const secure = window.location.protocol === "https:" ? "; Secure" : "";
    document.cookie = `${cookieName}=${encodeURIComponent(locationId)}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
  }, [cookieName, locationId]);

  return null;
}
