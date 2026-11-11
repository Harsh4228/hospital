import { describe, expect, it } from "vitest";
import { amountInWords, splitTax, taxSummary } from "./gst";
import { bill } from "./test-fixtures";

describe("taxSummary", () => {
  it("groups lines by GST rate with their taxable value, after discount", () => {
    const items = [
      ...bill().items,
      { id: "line-3", serviceId: "svc-3", code: "XRAY", name: "X-ray", category: "IMAGING" as const, quantity: 2, unitPriceMinor: 10000, discountMinor: 2000, taxName: "GST 18%", taxRateBasisPoints: 1800, taxMinor: 3240, totalMinor: 21240 },
    ];
    const summary = taxSummary(items);
    expect(summary.rows).toEqual([
      { rateBasisPoints: 0, taxableMinor: 50000, taxMinor: 0, cgstMinor: 0, sgstMinor: 0 },
      { rateBasisPoints: 1800, taxableMinor: 38000, taxMinor: 6840, cgstMinor: 3420, sgstMinor: 3420 },
    ]);
    expect(summary).toMatchObject({ taxableMinor: 88000, taxMinor: 6840, cgstMinor: 3420, sgstMinor: 3420 });
  });
});

describe("splitTax", () => {
  it("splits CGST and SGST equally, and the halves always add up", () => {
    expect(splitTax(3600)).toEqual({ cgstMinor: 1800, sgstMinor: 1800 });
    expect(splitTax(3601)).toEqual({ cgstMinor: 1801, sgstMinor: 1800 });
  });
});

describe("amountInWords", () => {
  it("writes rupees and paise the Indian way", () => {
    expect(amountInWords(73600)).toBe("Rupees Seven Hundred Thirty Six only");
    expect(amountInWords(10050)).toBe("Rupees One Hundred and Fifty Paise only");
    expect(amountInWords(12345678900)).toBe("Rupees Twelve Crore Thirty Four Lakh Fifty Six Thousand Seven Hundred Eighty Nine only");
    expect(amountInWords(0)).toBe("Rupees Zero only");
  });
});
