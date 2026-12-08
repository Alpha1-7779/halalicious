import { expect, it } from "vitest";
import { adminPlaceholder } from "./placeholders";

it.each(["Pickup times", "Weight and price", "Description"])(
  "uses the shared owner-setting wording for %s",
  (field) => expect(adminPlaceholder(field)).toBe(field + ": set in admin"),
);
