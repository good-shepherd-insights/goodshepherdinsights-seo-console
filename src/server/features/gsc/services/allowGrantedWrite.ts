import { GoogleWriteRepository } from "@/server/features/gsc/repositories/GoogleWriteRepository";
import { GOOGLE_WRITE_SCOPES, type GoogleWriteKind } from "@/shared/gsc";

/**
 * After a consent that adds a Google write permission (state carries the
 * project and kind): records the yes on that project's connection only
 * (googleWriteAccess.ts), and only when Google granted the scope. An omitted
 * scope means everything asked for was granted. False when the box was left
 * unchecked; true for an ordinary connect, which asks for no write.
 */
export async function allowGrantedWrite(
  state: { projectId?: string; writeKind?: GoogleWriteKind },
  userId: string,
  grantedScope: string | undefined,
) {
  if (!state.projectId || !state.writeKind) return true;
  const scope = GOOGLE_WRITE_SCOPES[state.writeKind];
  if (grantedScope && !grantedScope.split(/\s+/).includes(scope)) return false;
  await GoogleWriteRepository.setWriteAllowed({
    projectId: state.projectId,
    connectedByUserId: userId,
    kind: state.writeKind,
    allowed: true,
  });
  return true;
}
