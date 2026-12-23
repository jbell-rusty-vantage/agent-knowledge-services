"""Supabase metadata diagnostics. No object names, URLs, payloads or credentials."""

import datetime as dt
import json

PARENTS = {"aieng-storage": "aieng-db", "biotech-storage": "biotech-db"}


def describe(planes, name):
    storage = planes.get(name, {})
    parent = PARENTS[name]
    database = planes.get(parent, {})
    domain = name.removesuffix("-storage")
    if not (
        storage.get("parent") == parent
        and storage.get("kind") == "storage"
        and database.get("kind") == "postgres"
        and storage.get("posture") == "protected"
        and storage.get("domain") == database.get("domain") == domain
        and storage.get("location") == database.get("location") == "remote"
        and storage.get("project_ref")
        and storage["project_ref"] == database.get("project_ref")
        and storage.get("url") == database.get("url") == f"https://{storage['project_ref']}.supabase.co"
    ):
        raise ValueError("Storage and parent project identities must match")
    buckets = storage.get("buckets")
    if (not isinstance(buckets, dict) or not buckets or set(buckets) != set(storage.get("protected_buckets", []))
            or storage.get("disposable_buckets") or storage.get("other_buckets")
            or not all(isinstance(spec, dict) and spec.get("owner") and spec.get("purpose")
                       for spec in buckets.values())):
        raise ValueError("review protected bucket membership")
    proposed = storage.get("proposed_routes")
    if not isinstance(proposed, dict) or not proposed or not all(isinstance(b, str) and b for b in proposed.values()):
        raise ValueError("review proposed storage routes")
    routes = {
        role: {"bucket": bucket, "in_inventory": bucket in buckets}
        for role, bucket in proposed.items()
    }
    return {
        "storage_plane": name, "parent": parent, "domain": domain,
        "key_layout": ("<tenant>/<hex[:2]>/<hex> for current KS SupabaseArtifactStore writes"
                       if domain == "aieng" else "See the intake bucket key fields"),
        "project_ref": storage["project_ref"], "buckets": buckets,
        "proposed_routes": routes, "writer_verified": False,
        "visibility": "private", "source": "registry only", "guide": "docs/STORAGE.md",
    }


INVENTORY = """SELECT b.id AS bucket, b.public, b.file_size_limit, b.allowed_mime_types,
       (SELECT count(*) FROM storage.objects o WHERE o.bucket_id = b.id) AS objects,
       (SELECT relrowsecurity FROM pg_class WHERE oid = 'storage.objects'::regclass) AS objects_rls,
       row_security_active('storage.buckets') OR row_security_active('storage.objects') AS filtered
FROM storage.buckets b ORDER BY b.id"""

LAYOUT = """SELECT bucket_id AS bucket, count(*) AS objects,
       min(cardinality(string_to_array(name,'/'))) AS min_segments,
       max(cardinality(string_to_array(name,'/'))) AS max_segments,
       count(*) FILTER (WHERE name ~ '^[^/]+/[0-9a-f]{2}/[0-9a-f]{64}$'
           AND split_part(name,'/',2) = left(split_part(name,'/',3),2)) AS ks_keys,
       count(*) FILTER (WHERE name ~ '^sha256/[0-9a-f]{64}$') AS intake_keys,
       row_security_active('storage.objects') AS filtered
FROM storage.objects GROUP BY bucket_id ORDER BY bucket_id"""

LINKS = {
    "aieng": """SELECT 'orchestration.artifact' AS source, count(*) AS refs,
       count(*) FILTER (WHERE o.id IS NULL) AS unmatched,
       count(*) FILTER (WHERE o.id IS NOT NULL AND o.metadata->>'size' IS DISTINCT FROM a.size_bytes::text) AS size_differences,
       row_security_active('orchestration.artifact') OR row_security_active('storage.objects') AS filtered
FROM orchestration.artifact a
LEFT JOIN storage.objects o ON o.bucket_id = a.storage_bucket AND o.name = a.object_path""",
    "biotech": """SELECT 'source_intake.blob' AS source, count(*) AS refs,
       count(*) FILTER (WHERE o.id IS NULL) AS unmatched,
       count(*) FILTER (WHERE o.id IS NOT NULL AND o.metadata->>'size' IS DISTINCT FROM b.byte_size::text) AS size_differences,
       row_security_active('source_intake.blob') OR row_security_active('storage.objects') AS filtered
FROM source_intake.blob b
LEFT JOIN storage.objects o ON o.bucket_id = 'source-intake' AND o.name = b.storage_key
WHERE b.uploaded_at IS NOT NULL
UNION ALL
SELECT 'source_intake.published_object', count(*),
       count(*) FILTER (WHERE o.id IS NULL),
       count(*) FILTER (WHERE o.id IS NOT NULL AND o.metadata->>'size' IS DISTINCT FROM p.byte_size::text),
       row_security_active('source_intake.published_object') OR row_security_active('storage.objects')
FROM source_intake.published_object p
LEFT JOIN storage.objects o ON o.bucket_id = p.bucket AND o.name = p.key""",
}


def query(domain, verb):
    return {"inspect": INVENTORY, "layout": LAYOUT, "links": LINKS[domain]}[verb]


def report(profile, verb, rows):
    review = []
    if not rows:
        review.append("no visible rows")
    if any(row["filtered"] is not False for row in rows):
        review.append("row policies active for this reader, coverage unverified")
    if verb == "inspect":
        buckets = profile["buckets"]
        seen = {row["bucket"] for row in rows}
        review.extend(f"{name}: not visible" for name in sorted(set(buckets) - seen))
        for row in rows:
            name = row["bucket"]
            if row["public"] is not False:
                review.append(f"{name}: private setting missing")
            if row["objects_rls"] is not True:
                review.append(f"{name}: object RLS not confirmed")
            if name not in buckets:
                review.append(f"{name}: unclassified")
                continue
            limit = buckets[name].get("limit_mib")
            if row["file_size_limit"] != (None if limit is None else limit * 1024**2):
                review.append(f"{name}: size limit changed")
            if row["allowed_mime_types"] is not None:
                review.append(f"{name}: MIME policy changed")
    elif verb == "layout":
        for row in rows:
            bucket = row["bucket"]
            if bucket not in profile["buckets"]:
                review.append(f"{bucket}: unclassified")
            if bucket == "source-intake" and row["objects"] != row["intake_keys"]:
                review.append(f"{bucket}: check intake key exceptions")
            if profile["domain"] == "aieng" and bucket in {
                "source-captures", "content-derivatives", "research-ingestion-intents",
                "research-reports", "ai-engineer-cloud-bucket",
            } and row["objects"] != row["ks_keys"]:
                review.append(f"{bucket}: preserve and resolve keys outside the current KS pattern")
    else:
        expected = {spec["reference"] for spec in profile["buckets"].values() if "reference" in spec}
        if {row["source"] for row in rows} != expected:
            review.append("incomplete reference coverage")
        for row in rows:
            if not row["refs"]:
                review.append(f"{row['source']}: no references to verify")
            if row["unmatched"] or row["size_differences"]:
                review.append(f"{row['source']}: review missing metadata or differing sizes")
    return {
        "storage_plane": profile["storage_plane"], "project_ref": profile["project_ref"],
        "operation": verb, "scope": "visible metadata only",
        "observations": rows, "review": review,
        "unverified": ["object bytes", "reader permissions", "active writer", "restore"],
    }


def replay(profile, verb, path):
    """Accept the live diagnostic envelope or the same fields from an authorized reader."""
    with path.open(encoding="utf-8-sig") as source:
        payload = source.read(1_000_001)
    if len(payload) > 1_000_000:
        raise ValueError("snapshot exceeds size limit")
    data = json.loads(payload)
    if not isinstance(data, dict) or data["operation"] != verb or any(
        data[key] != profile[key] for key in ("project_ref", "storage_plane")
    ):
        raise ValueError("wrong target")
    observed = dt.datetime.fromisoformat(data["observed"])
    rows = data["observations"]
    if observed.tzinfo is None or not isinstance(rows, list) or len(rows) > 500:
        raise ValueError("invalid observation")
    inventory = verb == "inspect"
    identifier = "source" if verb == "links" else "bucket"
    counts = {"objects"} if inventory else {"refs", "unmatched", "size_differences"}
    if verb == "layout":
        counts = {"objects", "min_segments", "max_segments", "ks_keys", "intake_keys"}
    flags = {"public", "objects_rls", "filtered"} if inventory else {"filtered"}
    fields = counts | flags | {identifier}
    if inventory:
        fields.update({"file_size_limit", "allowed_mime_types"})
    seen = set()
    for row in rows:
        if not isinstance(row, dict) or set(row) != fields:
            raise ValueError("unexpected fields")
        label = row[identifier]
        if not isinstance(label, str) or not label or label in seen:
            raise ValueError("invalid label")
        seen.add(label)
        if any(type(row[k]) is not int or row[k] < 0 for k in counts):
            raise ValueError("invalid count")
        if any(type(row[k]) is not bool for k in flags):
            raise ValueError("invalid flag")
        if verb == "layout" and (not row["objects"] or row["min_segments"] > row["max_segments"]
                                 or row["ks_keys"] + row["intake_keys"] > row["objects"]):
            raise ValueError("invalid layout counts")
        if inventory:
            limit, types = row["file_size_limit"], row["allowed_mime_types"]
            if limit is not None and (type(limit) is not int or limit < 0):
                raise ValueError("invalid limit")
            if types is not None and (not isinstance(types, list) or not all(isinstance(t, str) for t in types)):
                raise ValueError("invalid media types")
    return {"source": "offline replay", "observed": observed.isoformat(), **report(profile, verb, rows)}
