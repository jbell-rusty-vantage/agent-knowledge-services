type Proposal = {
  kind?: string;
  op?: string;
  proposalId?: string;
  proposalRef?: string;
  ref?: string;
  disposition?: string;
  status?: string;
  outcome?: string;
  reasons?: string[];
  warnings?: string[];
};

export function summarizeProposals(proposals: Proposal[] = []) {
  return proposals.map((p) => ({
    op: p.kind ?? p.op,
    ref: p.proposalId ?? p.proposalRef ?? p.ref,
    outcome: p.disposition ?? p.outcome ?? p.status,
    reasons: p.reasons ?? [],
    warnings: p.warnings ?? [],
  }));
}
