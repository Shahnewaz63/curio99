import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const source = readFileSync(path.join(import.meta.dirname, "Home.tsx"), "utf8");

describe("homepage storefront", () => {
  it("shows the current book, price and order actions", () => {
    expect(source).toContain('bookName: "AI সহজপাঠ"');
    expect(source).toContain("bookPrice: 299");
    expect(source).toContain("১৪৯ পৃষ্ঠা");
    expect(source).toContain("এখনই অর্ডার করুন");
    expect(source).toContain("1wUlCiOLlR9JFlsmRrN2ADoBjhl1cPSNK");
    expect(source).toContain('href="/track-order"');
    expect(source).not.toContain("line-through");
  });

  it("keeps contact details and payment options", () => {
    expect(source).toContain('contactNumber: "+880 1603453483"');
    expect(source).toContain('whatsAppNumber: "8801603453483"');
    expect(source).toContain('bkashNumber: "01908579453"');
    expect(source).toContain("/images/bkash.png");
    expect(source).toContain('name: "Md Atikuzzaman"');
  });

  it("caps quantity at the server limit and validates bKash details", () => {
    expect(source).toContain("const MAX_QUANTITY = 50;");
    expect(source).toContain('form.payment === "bkash" && !form.bkashNumber.trim()');
    expect(source).toContain('form.payment === "bkash" && !form.transactionId.trim()');
  });
});
