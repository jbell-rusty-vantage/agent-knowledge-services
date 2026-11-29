#!/usr/bin/env node
// Mission CLI for the deployed eve research agent.
//   node scripts/mission.mjs start <spec.json> [--restart]
//   node scripts/mission.mjs status <missionId>
//   node scripts/mission.mjs follow <missionId|sessionId> [--from N]
//   node scripts/mission.mjs say <missionId> "<message>"
//   node scripts/mission.mjs audit <missionId>        (model usage and capability calls)
//   node scripts/mission.mjs pull <missionId> <outDir>
// Reads EVE_RESEARCH_URL and EVE_MISSION_TOKEN from the environment or ../../../.secrets/eve-research.env.
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { dirname, join, resolve, relative, isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const secrets = resolve(here, "../../../../../.secrets/eve-research.env");
if (existsSync(secrets)) {
  for (const line of readFileSync(secrets, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z_]+)=(.*)$/.exec(line);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}
const BASE = (process.env.EVE_RESEARCH_URL || "http://localhost:3000").replace(/\/$/, "");
const TOKEN = process.env.EVE_MISSION_TOKEN;
const H = { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" };

async function api(path, init = {}) {
  const res = await fetch(`${BASE}${path}`, { ...init, headers: { ...H, ...(init.headers || {}) } });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text; }
  if (!res.ok) throw new Error(`${res.status} ${path}: ${typeof body === "string" ? body.slice(0, 500) : JSON.stringify(body).slice(0, 1500)}`);
  return body;
}

function summarize(ev) {
  const t = ev.type || ev.event || "?";
  const d = ev.data || {};
  switch (t) {
    case "call.started": return `call ${d.name ?? d.toolName ?? ""} ${d.taskId ? `task=${d.taskId}` : ""}`;
    case "call.settled": return `done ${d.name ?? ""} ${d.error ? `ERROR ${JSON.stringify(d.error).slice(0, 200)}` : ""}`;
    case "child.opened": return `child ${d.name} ${d.sessionId}`;
    case "turn.settled": return `turn ${d.outcome} ${d.error ? JSON.stringify(d.error).slice(0, 300) : ""}`;
    case "turn.paused": return `PAUSED ${JSON.stringify(d).slice(0, 300)}`;
    case "interaction.opened": return `INTERACTION ${JSON.stringify(d).slice(0, 400)}`;
    case "message.completed": case "reply.completed": return `reply: ${String(d.text ?? "").slice(0, 400)}`;
    case "context.settled": return `context ${d.kind}`;
    case "model.settled": case "model.completed": return d.usage ? `model usage ${JSON.stringify(d.usage).slice(0, 200)}` : null;
    case "session.ended": return `SESSION ENDED ${d.outcome}`;
    default: return null;
  }
}

async function follow(sessionId, from = 0) {
  const res = await fetch(`${BASE}/eve/v1/session/${sessionId}/stream?startIndex=${from}`, { headers: H });
  if (!res.ok || !res.body) throw new Error(`stream ${res.status}: ${await res.text()}`);
  const dec = new TextDecoder();
  let buf = "";
  for await (const chunk of res.body) {
    buf += dec.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const ev = JSON.parse(line);
        const s = summarize(ev);
        if (s) console.log(`${new Date().toISOString().slice(11, 19)} ${s}`);
        if (process.env.MISSION_RAW) console.log(line.slice(0, 2000));
      } catch { /* ignore partial */ }
    }
  }
}

const [cmd, a, b] = process.argv.slice(2);
if (!TOKEN) throw new Error("EVE_MISSION_TOKEN is not set");
if (cmd === "start") {
  const spec = JSON.parse(readFileSync(a, "utf8"));
  const r = await api(`/missions${process.argv.includes("--restart") ? "?restart=1" : ""}`, { method: "POST", body: JSON.stringify(spec) });
  console.log(JSON.stringify(r, null, 2));
} else if (cmd === "status") {
  console.log(JSON.stringify(await api(`/missions/${a}`), null, 2));
} else if (cmd === "follow") {
  const sid = a.startsWith("wrun_") ? a : (await api(`/missions/${a}`)).sessionId;
  const fromIdx = process.argv.indexOf("--from");
  await follow(sid, fromIdx > 0 ? Number(process.argv[fromIdx + 1]) : 0);
} else if (cmd === "say") {
  console.log(JSON.stringify(await api(`/missions/${a}/messages`, { method: "POST", body: JSON.stringify({ message: b }) }), null, 2));
} else if (cmd === "watch") {
  // Polls the mission until the lead's latest turn settles or pauses; prints progress each interval.
  const every = Number(b || 120) * 1000;
  for (;;) {
    let st;
    try {
      st = await api(`/missions/${a}`);
    } catch (err) {
      console.log(`${new Date().toISOString().slice(11, 19)} status error, retrying: ${String(err).slice(0, 160)}`);
      await new Promise((r) => setTimeout(r, every));
      continue;
    }
    const res = await fetch(`${BASE}/eve/v1/session/${st.sessionId}/stream?follow=false`, { headers: H }).catch(() => null);
    if (!res) {
      await new Promise((r) => setTimeout(r, every));
      continue;
    }
    const lines = (await res.text()).split(String.fromCharCode(10)).map((l) => l.trim()).filter((l) => l.startsWith("{"));
    let last = null, children = 0, calls = 0, compactions = 0;
    const open = new Set();
    for (const l of lines) {
      try {
        for (const f of JSON.parse(l).facts ?? []) {
          if (f.type === "child.opened") children++;
          if (f.type === "call.started") calls++;
          if (f.type === "context.settled") compactions++;
          if (f.type === "interaction.opened") open.add(f.data?.interactionId);
          if (f.type === "interaction.settled") open.delete(f.data?.interactionId);
          if (f.type === "turn.settled" || f.type === "turn.paused" || f.type === "turn.started" || f.type === "interaction.opened") last = f;
        }
      } catch {}
    }
    const art = st.files.filter((f) => f.path.includes("/artifacts/")).length;
    const led = st.files.filter((f) => f.path.includes("/ledger/")).reduce((n, f) => n + f.size, 0);
    console.log(`${new Date().toISOString().slice(11, 19)} children=${children} calls=${calls} compactions=${compactions} artifacts=${art} ledgerBytes=${led} last=${last?.type}${last?.data?.outcome ? ":" + last.data.outcome : ""}`);
    const waiting = open.size > 0 && last && (last.type === "turn.paused" || last.type === "interaction.opened");
    if (last && (last.type === "turn.settled" || waiting)) {
      console.log(JSON.stringify(last.data).slice(0, 1500));
      break;
    }
    await new Promise((r) => setTimeout(r, every));
  }
} else if (cmd === "audit") {
  const mission = await api(`/missions/${a}`);
  const sessions = [];
  const seen = new Set();
  async function inspect(sessionId, agent) {
    if (seen.has(sessionId)) return;
    seen.add(sessionId);
    const response = await fetch(`${BASE}/eve/v1/session/${sessionId}/stream?follow=false`, { headers: H });
    if (!response.ok) throw new Error(`Stream HTTP ${response.status}`);
    const summary = { agent, models: [], calls: {}, costUsd: 0, outcomes: [], pending: [] };
    const pending = new Map();
    sessions.push(summary);
    for (const line of (await response.text()).split(/\r?\n/).filter(Boolean)) {
      for (const {type, data} of JSON.parse(line).facts ?? []) {
        if (type === "model.started" && !summary.models.includes(data.modelId)) summary.models.push(data.modelId);
        if (type === "call.requested") {
          const name = data.capability.name;
          summary.calls[name] = (summary.calls[name] ?? 0) + 1;
        }
        // Parent streams mirror child usage with a callId. Count each session's own model calls once.
        if (type === "usage.recorded" && !data.owner?.callId) summary.costUsd += data.usage.costUsd ?? 0;
        if (type === "turn.settled") summary.outcomes.push(data.outcome);
        if (type === "interaction.opened") pending.set(data.interactionId,data.request.kind);
        if (type === "interaction.settled") pending.delete(data.interactionId);
        if (type === "child.opened") await inspect(data.sessionId,data.name);
      }
    }
    summary.pending = [...pending.values()];
  }
  await inspect(mission.sessionId,"lead");
  console.log(JSON.stringify({missionId:a, sessions, costUsd:sessions.reduce((sum,s)=>sum+s.costUsd,0)},null,2));
} else if (cmd === "pull") {
  const st = await api(`/missions/${a}`);
  for (const f of st.files) {
    const rel = f.path.replace(`missions/${a}/`, "");
    const res = await fetch(`${BASE}/missions/${a}/files/${rel}`, { headers: H });
    if (!res.ok) throw new Error(`Pull HTTP ${res.status}`);
    const out = resolve(b, rel);
    const within = relative(resolve(b), out);
    if (!within || within.startsWith("..") || isAbsolute(within)) throw new Error("Invalid artifact path");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, await res.text());
    console.log(`${rel} (${f.size} B)`);
  }
} else {
  console.log("commands: start <spec> [--restart] | status <id> | follow <id> | say <id> <msg> | watch <id> | audit <id> | pull <id> <dir>");
}
