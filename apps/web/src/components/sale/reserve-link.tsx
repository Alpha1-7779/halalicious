import Link from "next/link";

export const RESERVE_ANCHOR = "reserve";

export function ReserveLink({ title }: { title: string }) {
  return (
    <Link
      href={`/#${RESERVE_ANCHOR}`}
      className="group flex min-h-11 flex-wrap items-center justify-center gap-x-4 bg-demo-ox2 px-4 py-2.5 text-center font-semibold text-demo-on-ox focus-visible:-outline-offset-4 focus-visible:shadow-none"
    >
      <span className="min-w-0 wrap-anywhere">{title}</span>
      <span className="inline-flex items-center gap-1.5 whitespace-nowrap font-bold text-demo-saf group-hover:underline">
        Reserve now
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 8h11m-4-4 4 4-4 4" />
        </svg>
      </span>
    </Link>
  );
}
