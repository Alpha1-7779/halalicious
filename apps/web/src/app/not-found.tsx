import { ButtonLink } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-8">
      <h1>Page not found</h1>
      <ButtonLink href="/" className="mt-5">Back to home</ButtonLink>
    </main>
  );
}
