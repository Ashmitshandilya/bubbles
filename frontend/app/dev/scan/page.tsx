import { notFound } from "next/navigation";
import ScanGallery from "./Gallery";

// Component gallery for the Night Scan kit, for design review and the frame-time check. Exists only when the dev preview flag is set at build time.
export default function Page() {
  if (process.env.NEXT_PUBLIC_UI_PREVIEW !== "1") notFound();
  return <ScanGallery />;
}
