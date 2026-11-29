import { timingSafeEqual } from "node:crypto";
import { extractBearerToken, withAuthChallenges, type AuthFn } from "eve/channels/auth";

/**
 * Service callers (Mission Control, the mission CLI) present `Authorization: Bearer <EVE_MISSION_TOKEN>`.
 * The token is a deployment secret; it is compared in constant time and never logged.
 */
export function missionTokenValid(header: string | null): boolean {
  const expected = process.env.EVE_MISSION_TOKEN;
  if (!expected || expected.length < 24) return false;
  const got = extractBearerToken(header) ?? "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const SERVICE_AUTH = {
  attributes: { role: "mission-operator" },
  authenticator: "belllabs-mission-token",
  principalId: "mission-control",
  principalType: "service",
} as const;

export const missionTokenAuth: AuthFn<Request> = withAuthChallenges(
  (request) => (missionTokenValid(request.headers.get("authorization")) ? SERVICE_AUTH : null),
  [{ scheme: "Bearer" }],
);
