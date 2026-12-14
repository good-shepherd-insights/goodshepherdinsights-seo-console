import { customerHasPaidPlan } from "@/server/billing/subscription";
import { AppError } from "@/server/lib/errors";
import { isHostedServerAuthMode } from "@/server/lib/runtime-env";
import { FREE_PLAN_LIMITS } from "@/shared/billing";

/** Free is one user and one project. The Plan has no limits, and a
 *  self-hosted app has no plans. */
async function isFreePlan(organizationId: string) {
  if (!(await isHostedServerAuthMode())) return false;
  return !(await customerHasPaidPlan(organizationId));
}

export async function assertCanAddProject(
  organizationId: string,
  activeProjects: number,
) {
  if (activeProjects < FREE_PLAN_LIMITS.projects) return;
  if (await isFreePlan(organizationId)) {
    throw new AppError(
      "PLAN_LIMIT_REACHED",
      "The Free plan includes one project. Upgrade to the Plan for unlimited projects.",
    );
  }
}

export async function assertCanAddMember(
  organizationId: string,
  members: number,
) {
  if (members < FREE_PLAN_LIMITS.users) return;
  if (await isFreePlan(organizationId)) {
    throw new AppError(
      "PLAN_LIMIT_REACHED",
      "The Free plan includes one user. Upgrade to the Plan to invite teammates.",
    );
  }
}
