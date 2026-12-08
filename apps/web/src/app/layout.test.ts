import { expect, it, vi } from "vitest";
import { metadata } from "./layout";

vi.mock("next/font/google", () => ({
  Archivo: () => ({ variable: "archivo" }),
  Source_Sans_3: () => ({ variable: "source-sans" }),
}));

it("declares the branded PNG as the browser icon", () => {
  expect(metadata.icons).toMatchObject({ icon: { url: "/brand/favicon.png", type: "image/png" } });
});
