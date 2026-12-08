import Link from "next/link";

export const RESERVE_ANCHOR = "reserve";

const variants = {
  bar: "flex min-h-11 flex-wrap items-center justify-center gap-x-4 bg-demo-ox2 px-4 py-2.5 text-center font-semibold text-demo-on-ox focus-visible:-outline-offset-4 focus-visible:shadow-none",
  button: "inline-flex min-h-11 w-fit items-center rounded-full bg-demo-saf px-5 py-2 font-bold text-demo-ox2 focus-visible:-outline-offset-4 focus-visible:outline-demo-ox focus-visible:shadow-none",
};

type ReserveLinkProps = { variant: "bar"; title: string } | { variant: "button" };

export function ReserveLink(props: ReserveLinkProps) {
  return (
    <Link href={`/#${RESERVE_ANCHOR}`} className={`group ${variants[props.variant]}`}>
      {props.variant === "bar" && <span className="min-w-0 wrap-anywhere">{props.title}</span>}
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap group-hover:underline ${props.variant === "bar" ? "font-bold text-demo-saf" : ""}`}>
        Reserve now
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M2.5 8h11m-4-4 4 4-4 4" />
        </svg>
      </span>
    </Link>
  );
}
