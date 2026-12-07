export type FlowNode = {
  id: string;
  label: string;
  detail?: string;
};

export type FlowEdge = {
  from: string;
  to: string;
  label?: string;
};

export type FlowDiagramOptions = {
  direction?: "horizontal" | "vertical";
  width?: number;
  height?: number;
  accent?: string;
  background?: string;
};

const escapeXml = (value: string) =>
  value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&apos;"
  })[character] ?? character);

/**
 * Create a self-contained SVG flow diagram from lecture concepts.
 * The output is deterministic and requires no image-generation API.
 */
export function createFlowDiagramSvg(
  nodes: FlowNode[],
  edges: FlowEdge[],
  options: FlowDiagramOptions = {}
): string {
  const direction = options.direction ?? "horizontal";
  const width = Math.max(320, options.width ?? 1200);
  const height = Math.max(220, options.height ?? 520);
  const accent = options.accent ?? "#5b82d6";
  const background = options.background ?? "#f6f8fc";
  const nodeWidth = direction === "horizontal" ? Math.min(250, width / Math.max(2, nodes.length + 1)) : Math.min(520, width - 80);
  const nodeHeight = 112;
  const gap = direction === "horizontal" ? (width - nodes.length * nodeWidth) / (nodes.length + 1) : 58;
  const positions = new Map<string, { x: number; y: number }>();

  nodes.forEach((node, index) => {
    const x = direction === "horizontal"
      ? gap + index * (nodeWidth + gap)
      : (width - nodeWidth) / 2;
    const y = direction === "horizontal"
      ? (height - nodeHeight) / 2
      : 48 + index * (nodeHeight + gap);
    positions.set(node.id, { x, y });
  });

  const edgeMarkup = edges.map((edge) => {
    const from = positions.get(edge.from);
    const to = positions.get(edge.to);
    if (!from || !to) return "";
    const x1 = direction === "horizontal" ? from.x + nodeWidth : from.x + nodeWidth / 2;
    const y1 = direction === "horizontal" ? from.y + nodeHeight / 2 : from.y + nodeHeight;
    const x2 = direction === "horizontal" ? to.x : to.x + nodeWidth / 2;
    const y2 = direction === "horizontal" ? to.y + nodeHeight / 2 : to.y;
    const label = edge.label
      ? `<text x="${(x1 + x2) / 2}" y="${(y1 + y2) / 2 - 12}" text-anchor="middle" class="edge-label">${escapeXml(edge.label)}</text>`
      : "";
    return `<path d="M ${x1} ${y1} L ${x2} ${y2}" class="edge" marker-end="url(#arrow)"/>${label}`;
  }).join("");

  const nodeMarkup = nodes.map((node) => {
    const point = positions.get(node.id);
    if (!point) return "";
    const label = escapeXml(node.label);
    const detail = node.detail ? escapeXml(node.detail) : "";
    return `<g transform="translate(${point.x} ${point.y})">
      <rect width="${nodeWidth}" height="${nodeHeight}" rx="18" class="node"/>
      <rect width="7" height="${nodeHeight}" rx="3" fill="${accent}"/>
      <text x="24" y="44" class="node-title">${label}</text>
      ${detail ? `<text x="24" y="75" class="node-detail">${detail}</text>` : ""}
    </g>`;
  }).join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="Educational flow diagram">
    <defs>
      <marker id="arrow" markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto"><path d="M0 0 L10 5 L0 10 Z" fill="${accent}"/></marker>
      <style>
        .node{fill:#fff;stroke:#dfe6f1;stroke-width:2}
        .node-title{font:700 22px Arial,sans-serif;fill:#263750}
        .node-detail{font:14px Arial,sans-serif;fill:#718199}
        .edge{fill:none;stroke:${accent};stroke-width:4;stroke-linecap:round}
        .edge-label{font:600 13px Arial,sans-serif;fill:#62738d}
      </style>
    </defs>
    <rect width="100%" height="100%" rx="22" fill="${background}"/>
    ${edgeMarkup}
    ${nodeMarkup}
  </svg>`;
}
