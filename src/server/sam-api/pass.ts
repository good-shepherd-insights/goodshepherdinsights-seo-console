import { importPKCS8, importSPKI, jwtVerify, SignJWT } from "jose";
import { z } from "zod";
import { getHostedBaseUrl } from "@/lib/auth";
import {
  getRequiredEnvValue,
  isHostedServerAuthMode,
} from "@/server/lib/runtime-env";

const passSchema = z.object({
  sub: z.string().min(1),
  organizationId: z.string().min(1),
  projectId: z.string().min(1),
  sessionId: z.string().min(1),
  // What SAM tells the model about the project; chat requests only.
  project: z
    .object({
      name: z.string(),
      domain: z.string().nullable(),
      locationCode: z.number(),
      languageCode: z.string(),
    })
    .optional(),
});

export type SamPass = z.infer<typeof passSchema>;

/** Server to server only: a pass never goes to a browser. */
async function signSamPass(pass: SamPass): Promise<string> {
  const key = await importPKCS8(
    await getRequiredEnvValue("SAM_PASS_PRIVATE_KEY"),
    "RS256",
  );
  return new SignJWT(pass)
    .setProtectedHeader({ alg: "RS256" })
    .setIssuer(getHostedBaseUrl())
    .setAudience(["sam", "sam-tools"])
    .setIssuedAt()
    .setExpirationTime("1h")
    .sign(key);
}

export async function verifySamPass(request: Request): Promise<SamPass | null> {
  const token = /^Bearer (.+)$/.exec(
    request.headers.get("authorization") ?? "",
  )?.[1];
  if (!token) return null;
  const key = await importSPKI(
    await getRequiredEnvValue("SAM_PASS_PUBLIC_KEY"),
    "RS256",
  );
  try {
    const { payload } = await jwtVerify(token, key, {
      algorithms: ["RS256"],
      issuer: getHostedBaseUrl(),
      audience: "sam-tools",
      requiredClaims: ["exp"],
    });
    return passSchema.parse(payload);
  } catch {
    return null;
  }
}

/** Calls SAM as the pass's user. Redirects are refused: they would carry the pass. */
export async function callSam(
  pass: SamPass,
  path: string,
  init: { method?: string; body?: object } = {},
): Promise<Response> {
  return fetch(new URL(path, await getRequiredEnvValue("SAM_INTERNAL_URL")), {
    method: init.method ?? (init.body ? "POST" : "GET"),
    redirect: "manual",
    headers: {
      authorization: `Bearer ${await signSamPass(pass)}`,
      "content-type": "application/json",
    },
    body: init.body && JSON.stringify(init.body),
  });
}

/** Erases SAM's copy of chats whose rows are being deleted. Each chat is
 *  deleted as its own user, the only one SAM lets delete it. */
export async function deleteSamChats(chats: SamPass[]): Promise<void> {
  if (!(await isHostedServerAuthMode())) return;
  for (const chat of chats) {
    const response = await callSam(
      chat,
      `/api/memory/threads/${chat.sessionId}?agentId=sam`,
      { method: "DELETE" },
    );
    // 404: SAM never stored this chat.
    if (!response.ok && response.status !== 404) {
      throw new Error(
        `SAM chat ${chat.sessionId} not erased: ${response.status}`,
      );
    }
  }
}
