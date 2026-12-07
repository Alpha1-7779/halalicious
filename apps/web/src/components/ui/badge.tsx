import type { ReactNode } from "react";

const tones = {
  truck: "bg-demo-rust text-demo-on-rust",
  saffron: "bg-demo-saf text-demo-ox2",
};

export function Badge({ children, tone = "truck" }: { children: ReactNode; tone?: keyof typeof tones }) {
  return (
    <span className={`inline-flex w-fit rounded-full px-3 py-1 text-sm font-bold ${tones[tone]}`}>
      {children}
    </span>
  );
}
