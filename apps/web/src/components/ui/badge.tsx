import type { ReactNode } from "react";

const tones = {
  green: "bg-brand-green text-brand-cream",
  gold: "bg-brand-oxblood text-brand-gold",
};

export function Badge({ children, tone = "green" }: { children: ReactNode; tone?: keyof typeof tones }) {
  return (
    <span className={`inline-flex w-fit rounded-full px-3 py-1 text-sm font-bold ${tones[tone]}`}>
      {children}
    </span>
  );
}
