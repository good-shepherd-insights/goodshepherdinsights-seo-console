import { DashboardCacheService } from "@/server/features/dashboard/services/DashboardCacheService";
import { ProjectRepository } from "@/server/features/projects/repositories/ProjectRepository";
import { AppError } from "@/server/lib/errors";
import { deleteSamChats } from "@/server/sam-api/pass";
import type { ArchivedProjectInput } from "@/types/schemas/projects";

/**
 * Deletes an archived project: it leaves every list for good, and its data
 * and history are kept for the API (see ProjectRepository). Its chat
 * transcripts and cached Google reports are then removed best-effort.
 */
export async function deleteArchivedProject(
  organizationId: string,
  input: ArchivedProjectInput,
) {
  const projectId = input.archivedProjectId;
  const samSessions = await ProjectRepository.deleteArchivedProject(
    projectId,
    organizationId,
  );
  if (!samSessions) throw new AppError("NOT_FOUND");

  const cleanups: Promise<unknown>[] = [
    DashboardCacheService.deleteGscCache(projectId),
    deleteSamChats(
      samSessions.map((session) => ({
        sub: session.userId,
        organizationId,
        projectId,
        sessionId: session.id,
      })),
    ),
  ];
  const results = await Promise.allSettled(cleanups);
  for (const result of results) {
    if (result.status === "rejected") {
      console.warn(
        `Failed to clean up deleted project ${projectId}:`,
        result.reason,
      );
    }
  }
  return { success: true };
}
