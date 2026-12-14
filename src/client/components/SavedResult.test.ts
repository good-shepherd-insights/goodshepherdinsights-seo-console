import { describe, expect, it } from "vitest";
import { SAVED_ONLY_HEADER } from "@/shared/saved-results";
import { paidHeaders, runOnSubmit } from "./SavedResult";

const savedOnly = { [SAVED_ONLY_HEADER]: "1" };

describe("paidHeaders", () => {
  it("lets a submitted search fetch once, then opens saved copies only", () => {
    const queryKey = ["domain-overview", "p1", "example.com", "domain"];
    expect(paidHeaders({ queryKey })).toEqual(savedOnly);

    runOnSubmit([["domain-overview", "p1", "example.com"]]);
    expect(
      paidHeaders({ queryKey: ["domain-overview", "p1", "other.com"] }),
    ).toEqual(savedOnly);
    expect(paidHeaders({ queryKey })).toBeUndefined();
    // Spent: reopening the same search, as back/forward does, never buys.
    expect(paidHeaders({ queryKey })).toEqual(savedOnly);
  });
});
