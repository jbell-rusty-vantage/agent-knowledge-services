import { lintCypherQuery, parse } from "@neo4j-cypher/language-support";

type Tree = { getText(): string; children?: Tree[] | null; symbol?: { type: number } };

/** Compare the parse tree and terminal identities, including direction, labels,
 * parameters and literal text. Comments and whitespace are not instructions. */
function signature(node: unknown): unknown {
  if (!node || typeof node !== "object" || !("getText" in node) || typeof node.getText !== "function")
    throw Error("INVALID_TREE");
  const tree = node as Tree;
  if (tree.symbol) return [tree.symbol.type, tree.getText()];
  if (!Array.isArray(tree.children)) throw Error("INVALID_NODE");
  return [tree.constructor.name, ...tree.children.map(signature)];
}

function parsed(text: string): string | null {
  if (!text || text.length > 200_000 || text.includes("\0") || Buffer.from(text).toString() !== text) return null;
  try {
    if (lintCypherQuery(text, {}).some((issue) => issue.severity === 1)) return null;
    const statements = parse(text);
    const tree = statements[0];
    return statements.length === 1 && tree ? JSON.stringify(signature(tree)) : null;
  } catch {
    return null;
  }
}

/** Only host-reviewed parameterized templates from the selected slicer qualify.
 * Dispatch the trusted template, never client text. The graph worker separately
 * checks graph identity, parameters, current admission and effect marker. */
export function planCypher(statement: string, writeList: Readonly<Record<string, string>>) {
  const actual = parsed(statement);
  if (!actual) return { accepted: false, rule: "parse" } as const;
  const matches = Object.entries(writeList).filter(([, approved]) => parsed(approved) === actual);
  const match = matches[0];
  if (matches.length !== 1 || !match) return { accepted: false, rule: "outside_write_list" } as const;
  return { accepted: true, template: match[0], query: match[1] } as const;
}
