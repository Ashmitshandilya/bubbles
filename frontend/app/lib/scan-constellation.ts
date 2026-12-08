// Where a constellation label goes. A label sits on the side of its bubble that faces away from the links, so a link line never runs
// through a word. Pure, so the rule is tested.

export type LabelNode = { id: string; x: number; y: number };
export type LabelLink = { from: string; to: string };

/** "below" unless the node's links run downward, in which case "above". */
export function labelSide(node: LabelNode, nodes: LabelNode[], links: LabelLink[]): "above" | "below" {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  let down = 0;
  for (const l of links) {
    const other = l.from === node.id ? byId.get(l.to) : l.to === node.id ? byId.get(l.from) : undefined;
    if (other) down += Math.sign(other.y - node.y);
  }
  return down > 0 ? "above" : "below";
}
