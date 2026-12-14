import { PRODUCT_NAME } from "@/shared/branding";
import setupPrompt from "./agentSetupPrompt.md?raw";

const fill = (text: string, origin: string) =>
  text
    .trim()
    .replaceAll("{{PRODUCT_NAME}}", PRODUCT_NAME)
    .replaceAll("{{ORIGIN}}", origin);

export function getAgentSetupPrompt(origin: string) {
  return fill(setupPrompt, origin);
}

export function getAgentUpdatePrompt(origin: string) {
  return `Update my installed ${PRODUCT_NAME} skills. The current list is at ${origin}/skills/index.md, and each entry links to the latest version. Update only these skills, in the place they are installed now. Keep my MCP connection, sign-in and personal edits, and ask before replacing an edit that conflicts. Then tell me what changed and whether I need to reload.`;
}
