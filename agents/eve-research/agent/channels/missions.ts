import { createHash } from "node:crypto";
import { defineChannel, GET, POST } from "eve/channels";
import { createUnauthorizedResponse } from "eve/channels/auth";
import { missionTokenValid, SERVICE_AUTH } from "../lib/auth";
import { loadSpec, specPath, revisionPath } from "../lib/mission";
import { directModelKeys } from "../lib/models";
import { MissionSpec, missionMarker } from "../lib/mission-schema";
import { getText, listPaths, putText } from "../lib/store";

/**
 * Mission API. POST /missions stores a validated spec and starts the lead session at the
 * channel address `mission:<id>`; the agent configures itself from that spec. GET routes report
 * status and return artifacts. Streams use the standard /eve/v1/session/:id/stream route.
 */

const digest = (spec: MissionSpec) => createHash("sha256").update(JSON.stringify(spec)).digest("hex");
const missionAuth = (missionId: string, contractRevision: string) => ({
  ...SERVICE_AUTH,
  attributes: { ...SERVICE_AUTH.attributes, missionId, contractRevision },
});

const unauthorized = () =>
  createUnauthorizedResponse({ message: "Mission token required.", challenges: [{ scheme: "Bearer" }] });
const isLocal = () => process.env.NODE_ENV === "development" || process.env.EVE_DEV === "1";
const authorized = (req: Request) => missionTokenValid(req.headers.get("authorization")) || isLocal();

export default defineChannel({
  routes: [
    POST("/missions", async (req, { from, resolveSession }) => {
      if (!authorized(req)) return unauthorized();
      let spec;
      try {
        spec = MissionSpec.parse(await req.json());
      } catch (err) {
        return Response.json(
          { ok: false, error: "invalid mission spec", detail: String(err).slice(0, 4000) },
          { status: 400 },
        );
      }
      if (spec.schemaVersion && Buffer.byteLength(JSON.stringify(spec)) > 900_000)
        return Response.json({ error: "Contract exceeds the Eve memo size budget (900000 bytes)" }, { status: 413 });
      const missingKeys = [...directModelKeys(spec)].filter((key) => !process.env[key]?.trim());
      if (missingKeys.length) {
        return Response.json({ error: "Direct model credentials unavailable on this deployment", missingKeys }, { status: 503 });
      }
      if (!spec.schemaVersion && spec.modelProvider !== "gateway" && (spec.roles.length || spec.graph.schemaRelease)) {
        return Response.json(
          { error: "New delegated missions require modelProvider=gateway on this deployment" },
          { status: 400 },
        );
      }
      const existing = await getText(specPath(spec.id));
      const source = from(`mission:${spec.id}`);
      if (existing && new URL(req.url).searchParams.get("restart") !== "1") {
        return Response.json(
          { ok: false, error: `mission ${spec.id} exists; POST with ?restart=1 to replace its spec and continue` },
          { status: 409 },
        );
      }
      if (existing) {
        const previous = MissionSpec.parse(JSON.parse(existing));
        const layout = (s: typeof spec) =>
          s.subagents.map((r) => [
            r.kind,
            r.name,
            r.kind === "local-slot"
              ? [r.profile, r.model.id, r.model.reasoning, r.model.route ?? "gateway", r.sandbox]
              : [r.url, r.tokenEnv],
          ]);
        if (
          previous.schemaVersion !== spec.schemaVersion ||
          JSON.stringify(layout(previous)) !== JSON.stringify(layout(spec)) ||
          JSON.stringify(previous.sandbox) !== JSON.stringify(spec.sandbox)
        ) {
          return Response.json(
            { error: "Start a fresh mission to change the deployment layout, child models, or sandbox" },
            { status: 409 },
          );
        }
      }
      const revision = digest(spec);
      if (spec.schemaVersion) await putText(revisionPath(spec.id, revision), JSON.stringify(spec), "application/json");
      await putText(specPath(spec.id), JSON.stringify(spec, null, 2), "application/json");
      await putText(
        `missions/${spec.id}/status.json`,
        JSON.stringify({ startedAt: new Date().toISOString(), state: "started" }),
        "application/json",
      );
      const kickoff = [
        spec.schemaVersion ? "Mission instructions updated." : missionMarker(spec.id),
        `Work on "${spec.title}" using the current brief and its listed outputs.`,
      ].join("\n");
      const delivery = await source.send(kickoff, {
        auth: spec.schemaVersion ? missionAuth(spec.id, revision) : SERVICE_AUTH,
        title: `mission ${spec.id}`,
      });
      const session = await resolveSession(`mission:${spec.id}`).catch(() => undefined);
      return Response.json(
        { ok: true, missionId: spec.id, revision, sessionId: (session as any)?.id ?? null, delivery },
        { status: 202 },
      );
    }),

    POST("/missions/:id/messages", async (req, { from, params }) => {
      if (!authorized(req)) return unauthorized();
      const body = (await req.json()) as { message?: string };
      if (!body.message) return Response.json({ ok: false, error: "message required" }, { status: 400 });
      const spec = await loadSpec(params.id!);
      if (!spec) return Response.json({ error: "unknown mission" }, { status: 404 });
      const delivery = await from(`mission:${params.id}`).send(`${missionMarker(params.id!)}\n${body.message}`, {
        auth: spec.schemaVersion ? missionAuth(params.id!, digest(spec)) : SERVICE_AUTH,
      });
      return Response.json({ ok: true, delivery }, { status: 202 });
    }),

    GET("/missions/:id", async (req, { resolveSession, params }) => {
      if (!authorized(req)) return unauthorized();
      const spec = await loadSpec(params.id!);
      if (!spec) return Response.json({ ok: false, error: "unknown mission" }, { status: 404 });
      const session = await resolveSession(`mission:${params.id}`);
      const files = await listPaths(`missions/${params.id}/`);
      return Response.json({
        ok: true,
        missionId: spec.id,
        title: spec.title,
        sessionId: (session as any)?.id ?? null,
        outputs: spec.outputs.map((o) => ({
          ...o,
          present: files.some((f) => f.path.endsWith(`/artifacts/${o.name}`)),
        })),
        files,
      });
    }),

    GET("/missions/:id/files/*", async (req, { params }) => {
      if (!authorized(req)) return unauthorized();
      const rest = new URL(req.url).pathname.split(`/missions/${params.id}/files/`)[1] ?? "";
      const text = await getText(`missions/${params.id}/${decodeURIComponent(rest)}`);
      if (text === null) return new Response("not found", { status: 404 });
      return new Response(text, {
        headers: { "content-type": rest.endsWith(".json") ? "application/json" : "text/plain; charset=utf-8" },
      });
    }),
  ],
});
