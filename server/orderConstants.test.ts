import { describe, expect, it } from "vitest";
import { calculateOrderTotals, statusDescription, statusLabel } from "./orderConstants.js";

describe("order calculations", () => {
  it("uses the correct delivery charge for each Bangladesh delivery region", () => {
    expect(calculateOrderTotals("dhaka", 2)).toEqual({ bookPrice: 299, deliveryCharge: 60, total: 658 });
    expect(calculateOrderTotals("outside", 1)).toEqual({ bookPrice: 299, deliveryCharge: 100, total: 399 });
  });

  it("turns persistent status values into readable labels", () => {
    expect(statusLabel("confirmation_pending")).toBe("Confirmation Pending");
    expect(statusDescription("cancelled")).toContain("cancelled by the customer");
  });
});
