import { describe, expect, it } from "vitest";
import { disavowPropertyNote } from "./disavow";

describe("disavowPropertyNote", () => {
  it.each(["example.com", "example.com/blog", "https://example.com/page/"])(
    "names the host's https URL-prefix property for %s",
    (target) => {
      expect(disavowPropertyNote(target)).toContain(
        "add https://example.com/ as a URL-prefix property",
      );
    },
  );
});
