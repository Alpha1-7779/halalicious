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
    <div className="rounded-2xl border border-brand-green/20 bg-white p-5 text-center">
      <SunsetScene className="mx-auto max-w-xs" />
      <p className="mt-4 font-heading text-lg font-bold text-brand-green">{title}</p>
      {description && <p className="mt-1 text-brand-ink">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
