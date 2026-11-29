import browser from "@eve/agent-browser";

// Real browser (agent-browser + Chromium in the sandbox) for pages that need JavaScript, clicks or
// pagination: pricing pages, supplement-facts panels, registry and regulator search UIs.
export default browser({ contentBoundaries: true, maxOutputChars: 40_000 });
