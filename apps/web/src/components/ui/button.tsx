import Link from "next/link";
import type { ComponentProps } from "react";

const buttonStyles =
  "inline-flex min-h-11 items-center justify-center rounded-full px-5 py-2 text-center text-base font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-4 disabled:cursor-not-allowed disabled:border-brand-ink/30 disabled:bg-brand-cream disabled:text-brand-oxblood";

const variants = {
  primary: "border border-brand-green bg-brand-green text-brand-cream hover:bg-brand-green-light",
  secondary: "border border-brand-green bg-brand-cream text-brand-green hover:bg-white",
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

export function ButtonLink({
  variant = "primary",
  className = "",
  ...props
}: ComponentProps<typeof Link> & { variant?: ButtonVariant }) {
  return <Link {...props} className={`${buttonStyles} ${variants[variant]} ${className}`} />;
}
