import { createServerFn } from "@tanstack/react-start";
import { getRequest } from "@tanstack/react-start/server";
import { z } from "zod";
import {
  forgetWriteGrant,
  getWriteAccess,
  startWriteGrant,
} from "@/server/features/gsc/services/googleWriteAccess";
import { IndexingService } from "@/server/features/gsc/services/IndexingService";
import { SitemapService } from "@/server/features/gsc/services/SitemapService";
import { getPublicOrigin } from "@/server/mcp/public-origin";
import { requireProjectContext } from "@/serverFunctions/middleware";

const projectSchema = z.object({ projectId: z.string().min(1) });
const kindSchema = z.enum(["sitemap", "indexing"]);
const urlSchema = projectSchema.extend({
  url: z.url({ protocol: /^https?$/ }).max(2048),
});
// A send without the ticked attestation is refused here, before any work.
const sendSchema = urlSchema.extend({
  attested: z.literal(true),
  attestationVersion: z.string().min(1),
});

export const getGoogleWriteAccess = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema)
  .handler(({ context }) => getWriteAccess(context));

export const startGoogleWriteGrant = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(
    projectSchema.extend({ kind: kindSchema, callbackURL: z.string().min(1) }),
  )
  .handler(({ data, context }) =>
    startWriteGrant(context, {
      kind: data.kind,
      callbackURL: data.callbackURL,
      publicOrigin: getPublicOrigin(getRequest()),
    }),
  );

export const forgetGoogleWriteGrant = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema.extend({ kind: kindSchema }))
  .handler(({ data, context }) => forgetWriteGrant(context, data.kind));

export const listGscSitemaps = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema)
  .handler(({ context }) => SitemapService.listSitemaps(context));

export const getSitemapSubmitState = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(projectSchema)
  .handler(({ context }) => SitemapService.getSubmitState(context));

export const checkSitemap = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(urlSchema)
  .handler(({ data, context }) => SitemapService.preflight(context, data.url));

export const submitSitemap = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(sendSchema)
  .handler(({ data, context }) => SitemapService.submit(context, data));

export const getIndexingPageState = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(urlSchema)
  .handler(({ data, context }) =>
    IndexingService.getPageState(context, data.url),
  );

export const checkIndexingSubmit = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(urlSchema)
  .handler(({ data, context }) => IndexingService.preflight(context, data.url));

export const publishIndexingUrl = createServerFn({ method: "POST" })
  .middleware(requireProjectContext)
  .validator(sendSchema)
  .handler(({ data, context }) => IndexingService.publish(context, data));
