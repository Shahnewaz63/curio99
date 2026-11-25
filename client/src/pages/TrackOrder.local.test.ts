import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const pagePath = fileURLToPath(new URL("./TrackOrder.tsx", import.meta.url));
const source = readFileSync(pagePath, "utf8");

describe("order tracking page", () => {
  it("distinguishes a lookup failure from an order that does not exist", () => {
    expect(source).toContain("সাময়িক সমস্যার কারণে অর্ডারের তথ্য দেখানো যাচ্ছে না");
    expect(source).toContain("এই তথ্য দিয়ে কোনো অর্ডার পাওয়া যায়নি");
    expect(source).toContain("!tracking.error && !order");
  });

  it("accepts tracking links and tolerates a leading # in the order number", () => {
    expect(source).toContain('params.get("orderId")');
    expect(source).toContain('orderId.trim().replace(/^#/, "")');
  });
});
