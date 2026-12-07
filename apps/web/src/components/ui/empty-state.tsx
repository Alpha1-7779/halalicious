import type { ReactNode } from "react";
import { SunsetScene } from "@/components/sunset-scene";

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-demo-line bg-demo-card p-5 text-center">
      <SunsetScene className="mx-auto max-w-xs" />
      <p className="mt-4 font-heading text-lg font-bold text-demo-ink">{title}</p>
      {description && <p className="mt-1 text-demo-mute">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
