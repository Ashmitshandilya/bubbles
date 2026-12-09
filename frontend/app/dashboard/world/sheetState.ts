// What the home world has open, kept in the address so the URL is real: Back closes the sheet, and a link to /dashboard?area=sleep opens it.
// One thing at a time: a place, a chain, or a quiet panel. Pure, so it is tested.
import { AREAS, type AreaId } from "./areas";

export type Open = { kind: "area"; id: AreaId } | { kind: "link"; a: AreaId; b: AreaId } | { kind: "panel"; id: string };

const isArea = (v: string | null): v is AreaId => AREAS.some((a) => a.id === v);

export function readOpen(params: { get: (name: string) => string | null }, panels: readonly string[]): Open | null {
  const area = params.get("area");
  if (isArea(area)) return { kind: "area", id: area };
  const link = params.get("link")?.split("-");
  if (link && link.length === 2 && isArea(link[0]) && isArea(link[1]) && link[0] !== link[1]) return { kind: "link", a: link[0], b: link[1] };
  const panel = params.get("panel");
  if (panel && panels.includes(panel)) return { kind: "panel", id: panel };
  return null;
}

export function hrefFor(open: Open | null): string {
  if (!open) return "/dashboard";
  if (open.kind === "area") return `/dashboard?area=${open.id}`;
  if (open.kind === "link") return `/dashboard?link=${open.a}-${open.b}`;
  return `/dashboard?panel=${open.id}`;
}
