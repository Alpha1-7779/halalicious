export function SunsetScene({ className = "" }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 640 360"
      className={`block h-auto w-full rounded-2xl ${className}`}
      xmlns="http://www.w3.org/2000/svg"
    >
      <rect width="640" height="360" fill="var(--color-brand-gold)" />
      <circle cx="446" cy="117" r="78" fill="var(--color-brand-saffron)" />
      <path d="M0 190l78-36 54 24 67-82 33 36 54-8 45 59 54 6 53-24 60 32 47-62 95 40v185H0z" fill="var(--color-brand-orange)" />
      <path d="M0 227l80-17 62 14 108-32 108 28 94-27 97 18 91-18v167H0z" fill="var(--color-brand-oxblood)" opacity=".78" />
      <path d="M0 265c123-34 247-31 370-8 96 18 183 11 270-9v112H0z" fill="var(--color-brand-oxblood)" />
      <path d="M0 329c149-18 292-18 449-1 70 8 133 4 191-3v35H0z" fill="var(--color-brand-green)" />
      <path d="M47 302v-92m0 45H32q-9 0-9-9v-19m24 11h13q9 0 9-9v-26m497 105V203m0 61h18q12 0 12-12v-39m-30 34h-13q-11 0-11-11v-17" fill="none" stroke="var(--color-brand-green)" strokeWidth="9" strokeLinecap="round" />
      <ellipse cx="326" cy="310" rx="192" ry="12" fill="var(--color-brand-ink)" opacity=".42" />
      <path d="M153 296v-98a13 13 0 0 1 13-13h226v34h42l45 42v35z" fill="var(--color-brand-cream)" stroke="var(--color-brand-green)" strokeWidth="6" strokeLinejoin="round" />
      <path d="M154 268h325v24H154z" fill="var(--color-brand-green)" />
      <path d="M407 229h23l32 29h-55z" fill="var(--color-brand-green-light)" />
      <path d="M183 206h92v43h-92z" fill="var(--color-brand-green-light)" />
      <path d="M183 206h92v7h-92z" fill="var(--color-brand-saffron)" />
      <path d="M194 238h70v11h-70zM301 223h57v7h-57z" fill="var(--color-brand-green)" />
      <circle cx="329" cy="215" r="17" fill="var(--color-brand-gold)" />
      <path d="M322 217l5 5 9-13" fill="none" stroke="var(--color-brand-green)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M149 287h19m302 0h15" stroke="var(--color-brand-saffron)" strokeWidth="7" strokeLinecap="round" />
      <g fill="var(--color-brand-ink)">
        <circle cx="211" cy="294" r="24" />
        <circle cx="425" cy="294" r="24" />
      </g>
      <g fill="var(--color-brand-cream)">
        <circle cx="211" cy="294" r="8" />
        <circle cx="425" cy="294" r="8" />
      </g>
      <path d="M91 344h100m59 0h100m59 0h100" stroke="var(--color-brand-gold)" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
