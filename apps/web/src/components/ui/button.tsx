import Link from "next/link";
import type { ComponentProps } from "react";

const buttonStyles =
  "inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2 text-center text-base font-bold motion-safe:transition-colors disabled:cursor-not-allowed disabled:border-demo-line disabled:bg-demo-bg disabled:text-demo-mute";

const variants = {
  primary: "border border-demo-mute bg-demo-rust text-demo-on-rust not-disabled:hover:bg-demo-ox",
  secondary: "border border-demo-mute bg-demo-bg text-demo-ink not-disabled:hover:bg-demo-card",
};

type ButtonVariant = keyof typeof variants;

export function Button({
  variant = "primary",
  className = "",
  type = "button",
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return <button {...props} type={type} className={`${buttonStyles} ${variants[variant]} ${className}`} />;
}

// Native fragment links move keyboard focus to their in-page destination.
export function ButtonAnchor({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<"a"> & { variant?: ButtonVariant }) {
  return <a {...props} className={`${buttonStyles} ${variants[variant]} ${className}`} />;
}

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link {...props} className={`${buttonStyles} ${variants[variant]} ${className}`} />;
}
