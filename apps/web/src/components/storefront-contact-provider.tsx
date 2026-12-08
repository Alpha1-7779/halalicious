"use client";

import { createContext, type ReactNode } from "react";

type CallContact = {
  phoneTel: string;
  phoneDisplay: string;
};

export const StorefrontContactContext = createContext<CallContact | null>(null);

export function StorefrontContactProvider({ contact, children }: { contact: CallContact; children: ReactNode }) {
  return <StorefrontContactContext value={contact}>{children}</StorefrontContactContext>;
}
