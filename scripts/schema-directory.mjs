import { schema, profile, lab, labGrant, reader } from "./schema-lab.mjs";
import { directoryFor } from "../packages/knowledge-db/src/schema-workspace/directory.mjs";
import { hash } from "../packages/knowledge-db/src/schema-workspace/selection.mjs";
// Reviewed against the 0.12.0 archive. A future head needs a new description review.
const head = "20261120120000";
export const descriptions = {
  head,
  areas: [
    { id: "time", description: "Dated limit history and effective changes" },
    { id: "identity", description: "Identify offerings and relationships" },
    { id: "documents", description: "Document passages and digests" },
    { id: "evidence", description: "Claim support" },
  ],
  features: profile.features.map((f) => ({
    id: `feature:${f.id}`,
    head,
    area: {
      "dated-fact": "time",
      entity: "identity",
      edge: "identity",
      unit: "documents",
      digest: "documents",
      claim: "evidence",
    }[f.id],
    avoid: f.warning,
    required:
      f.id === "dated-fact"
        ? [
            "q:entity.resolve",
            "q:entity.at",
            "q:facts.history_for_stream",
            "q:facts.locators",
            "rel:temporal.segment#valid_during",
            "rel:temporal.segment#k_from",
            "rel:evidence.locator#selector",
          ]
        : [],
    purposes: {
      "rel:temporal.segment": "Value over time and revisions",
      "rel:temporal.stream": "Subject and scope key",
      "rel:evidence.locator": "Exact capture selector",
      "rel:evidence.segment_support": "Source attribution for a segment",
      "rel:catalog.entity": "Offering identity",
      "rel:catalog.relationship": "Links between entities",
      "rel:content.document_node": "Document structure",
      "rel:evidence.claim": "Statement to assess",
    },
    fields: {
      valid_during: "Effective interval",
      k_from: "First visible knowledge sequence",
      k_to: "End of visibility",
      revision_kind: "Kind of correction",
    },
  })),
};
export function fixture(role, change = {}) {
  if (role === "graph") return weather();
  const g = role === "producer" ? labGrant : reader;
  const scope = {
    tenant: "A",
    application: profile.application,
    binding: profile.binding,
    profile: profile.ref,
    profileHash: schema.profileHash,
    release: profile.release,
    head,
    task: `${role}@1`,
    slicer: g.scopes[0],
    purpose: g.preview ? "preview" : "read",
    ceiling: profile.scopes[g.scopes[0]],
  };
  const grant = { ...scope, ...g, ...change.grant };
  return directoryFor({
    scope,
    head: change.head ?? head,
    grant,
    descriptions: change.descriptions ?? descriptions,
    project: schema.project,
    read: (effective, slicer) =>
      lab(() => effective)("schema.slice", { application: scope.application, slicer, expectedSchemaHead: head }),
  });
}
function weather() {
  const head = "weather-1",
    scope = {
      tenant: "A",
      application: "weather",
      task: "observe@1",
      profile: "station@1",
      binding: "graph@1",
      slicer: "research",
      purpose: "read",
      head,
      ceiling: 3000,
    };
  const pages = [
    {
      id: "feature:station",
      title: "Weather station",
      summary: "Station altitude. Read only. Next schema.slice research/station",
      keywords: ["altitude", "station"],
      text: "Station types only",
    },
    {
      id: "node:Station",
      kind: "node_type",
      title: "Station",
      summary: "Observation site",
      text: "Station(altitude:float)",
      fields: [{ name: "altitude", type: "float" }],
    },
    {
      id: "edge:NEAR",
      kind: "relationship_type",
      title: "NEAR",
      summary: "Adjacent stations",
      text: "NEAR(distance:float)",
      fields: [{ name: "distance", type: "float" }],
    },
  ];
  const text = pages.map((p) => p.text).join("\n");
  return directoryFor({
    scope,
    grant: { ...scope, scopes: ["research"], read: true },
    head,
    project: () => ({ pages }),
    read: () => ({ text, schemaHead: head, sliceHash: hash(text), tokenCeiling: 1000 }),
    descriptions: {
      head,
      areas: [{ id: "climate", description: "Weather" }],
      features: [
        {
          id: "feature:station",
          head,
          area: "climate",
          avoid: "No observations",
          purposes: {},
          required: ["node:Station#altitude"],
        },
      ],
    },
  });
}
