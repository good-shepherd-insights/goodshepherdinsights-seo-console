import { parse as parseYaml } from "yaml";
import { z } from "zod";

// Public skills only: those marked `metadata.internal: true` are repo-dev
// tooling and stay out.
type PublicSkill = { name: string; description: string; body: string };

const frontmatterSchema = z.looseObject({
  name: z.string().min(1),
  description: z.string().min(1),
  metadata: z.looseObject({ internal: z.boolean().optional() }).optional(),
});

export function parseSkill(path: string, raw: string): PublicSkill | null {
  const match = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(raw);
  if (!match) throw new Error(`Skill has no frontmatter: ${path}`);
  const parsed = frontmatterSchema.safeParse(parseYaml(match[1]));
  if (!parsed.success) {
    throw new Error(`Skill frontmatter needs name + description: ${path}`);
  }
  const frontmatter = parsed.data;
  if (frontmatter.metadata?.internal === true) return null;
  // Public for `npx skills add` users but not an in-app workflow: it drafts
  // GitHub issues for contributors, which SAM has no surface for.
  if (frontmatter.name === "simple-issue-description") return null;
  return {
    name: frontmatter.name,
    description: frontmatter.description,
    body: match[2].trim(),
  };
}
