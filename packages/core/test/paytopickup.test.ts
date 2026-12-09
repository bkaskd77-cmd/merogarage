import { describe, expect, it } from "vitest";
import { claimPaymentMethod, payDetailsEmpty, payDetailsSchema } from "../src/paytopickup";

const empty = { esewa: "", khalti: "", bankName: "", accountName: "", accountNumber: "", note: "" };
const issue = (v: Partial<typeof empty>) => {
  const r = payDetailsSchema.safeParse({ ...empty, ...v });
  return r.success ? null : r.error.issues[0]?.message;
};

describe("pay details", () => {
  it("trims and accepts eSewa and a full bank account", () => {
    const r = payDetailsSchema.parse({ ...empty, esewa: " 9801234567 ", bankName: "NIC Asia", accountName: "Ganesh Auto", accountNumber: "0123  4567" });
    expect(r.esewa).toBe("9801234567");
    expect(r.accountNumber).toBe("0123 4567");
    expect(payDetailsEmpty(r)).toBe(false);
  });
  it("all empty is allowed and means none", () => {
    expect(payDetailsEmpty(payDetailsSchema.parse(empty))).toBe(true);
  });
  it("a bank needs both its name and the account number", () => {
    expect(issue({ bankName: "NIC Asia" })).toBe("payDetails.bank");
    expect(issue({ accountNumber: "01234567" })).toBe("payDetails.bank");
    expect(issue({ accountName: "Ganesh Auto" })).toBe("payDetails.bank");
  });
  it("refuses odd characters and wrong lengths (same as the database)", () => {
    expect(issue({ bankName: "NIC", accountNumber: "12<script>" })).toBe("payDetails.accountNumber");
    expect(issue({ bankName: "NIC", accountNumber: "123" })).toBe("payDetails.accountNumber");
    expect(issue({ esewa: "98" })).toBe("payDetails.esewa");
    expect(issue({ note: "x".repeat(201) })).toBe("payDetails.note");
  });
  it("a confirmed claim is recorded as QR/wallet or bank", () => {
    expect(claimPaymentMethod("esewa")).toBe("qr");
    expect(claimPaymentMethod("khalti")).toBe("qr");
    expect(claimPaymentMethod("bank")).toBe("bank");
  });
});
