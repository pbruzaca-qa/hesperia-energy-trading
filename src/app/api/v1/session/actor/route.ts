import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { actors, sessions } from "@/db/schema";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const switchActorSchema = z.object({
  actorId: z.uuid(),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/session/actor",
    action: "SESSION_ACTOR_SWITCH",
    entityType: "session",
    requiredPermission: "actor:switch",
    inputSchema: switchActorSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const [targetActor] = await tx
        .select()
        .from(actors)
        .where(
          and(
            eq(actors.workspaceId, ctx.workspace.id),
            eq(actors.id, input.actorId),
            eq(actors.isActive, true)
          )
        )
        .limit(1);

      if (!targetActor) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Requested actor was not found in the active workspace.",
        });
      }

      const previousActorId = ctx.actor.id;

      await tx
        .update(sessions)
        .set({
          activeActorId: targetActor.id,
          lastSeenAt: new Date(),
        })
        .where(
          and(
            eq(sessions.workspaceId, ctx.workspace.id),
            eq(sessions.id, ctx.session.id)
          )
        );

      return {
        status: 200,
        data: {
          sessionId: ctx.session.id,
          previousActorId,
          activeActorId: targetActor.id,
          employeeCode: targetActor.employeeCode,
          displayName: targetActor.displayName,
        },
        audit: {
          action: "SESSION_ACTOR_SWITCH",
          entityType: "session",
          entityId: ctx.session.id,
          beforeState: {
            activeActorId: previousActorId,
            employeeCode: ctx.actor.employeeCode,
          },
          afterState: {
            activeActorId: targetActor.id,
            employeeCode: targetActor.employeeCode,
          },
        },
      };
    },
  });
}