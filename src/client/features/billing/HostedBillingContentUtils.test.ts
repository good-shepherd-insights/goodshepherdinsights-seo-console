import { describe, expect, it } from "vitest";
import { parseTopUpAmount } from "./HostedBillingContentUtils";

describe("parseTopUpAmount", () => {
  it.each([
    ["5", { isValid: true, parsed: 5 }],
    ["5000", { isValid: true, parsed: 5000 }],
    ["4", { isValid: false, parsed: 20 }],
    ["5001", { isValid: false, parsed: 20 }],
    ["abc", { isValid: false, parsed: 20 }],
  ])("parses %s", (input, expected) => {
    expect(parseTopUpAmount(input)).toEqual(expected);
  });
});
