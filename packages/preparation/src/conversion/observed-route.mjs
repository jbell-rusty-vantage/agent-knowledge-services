// Compare an observed tool result against one bounded local path.
// No vendor client. Only authorized host observations enter here.
export function chooseConversion({ mediaType, external, rights, egress, freeOnly, requireRoute, quality }) {
  const candidates = [
    { id: "observed-tool@1", loss: ["cell styling"], price: 3 },
    {
      id: "deterministic-structural-text@1.0.0",
      loss: mediaType === "text/html" ? ["cell styling", "table layout"] : [],
      price: 0,
    },
  ].map((route, index) => {
    let skip = null;
    if (!["text/html", "text/plain"].includes(mediaType)) skip = "UNSUPPORTED";
    else if (!rights) skip = "RIGHTS_REQUIRED";
    else if (requireRoute && requireRoute !== route.id) skip = "ROUTE_REQUIRED";
    else if (index === 0 && mediaType !== "text/html") skip = "UNSUPPORTED";
    else if (index === 0 && (!external || !egress)) skip = external ? "EGRESS_DENIED" : "UNAVAILABLE";
    else if (freeOnly && route.price) skip = "FREE_ONLY";
    else if (
      !["text", "table", "exact"].includes(quality) ||
      (quality === "table" && route.loss.includes("table layout")) ||
      (quality === "exact" && route.loss.length)
    )
      skip = "QUALITY_REQUIRED";
    return { ...route, skip };
  });
  const selected = candidates
    .filter((c) => !c.skip)
    .sort((a, b) => a.loss.length - b.loss.length || a.price - b.price)[0];
  return {
    candidates,
    selected: selected ?? null,
    refusal: selected
      ? null
      : (candidates.find((c) => c.skip === "QUALITY_REQUIRED")?.skip ??
        candidates.find((c) => c.skip !== "ROUTE_REQUIRED")?.skip ??
        "ROUTE_REQUIRED"),
  };
}
