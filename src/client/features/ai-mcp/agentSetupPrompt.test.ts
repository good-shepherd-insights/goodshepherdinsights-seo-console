import { describe, expect, it } from "vitest";
import { getAgentSetupPrompt } from "./agentSetupPrompt";

describe("agent setup prompt", () => {
  it("points MCP and skills at the current instance, with no upstream links", () => {
    const prompt = getAgentSetupPrompt("https://seo.example.com");
    expect(prompt).toContain("https://seo.example.com/mcp");
    expect(prompt).toContain("https://seo.example.com/skills/index.md");
    expect(prompt).not.toContain("openseo.so");
    expect(prompt).not.toContain("internal: true");
  });
});
