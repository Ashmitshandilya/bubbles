import type { Metadata } from "next";
import { InviteClient } from "./InviteClient";

// A personal link is for one friend: it stays out of search results whatever the launch switch says, and the address is not passed on as a referrer.
export const metadata: Metadata = {
  title: "You are invited | Bubbles",
  description: "A friend invited you to Bubbles, a calm health companion that never diagnoses.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <InviteClient code={code} />;
}
