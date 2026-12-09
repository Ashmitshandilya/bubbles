import type { Metadata } from "next";
import { InviteClient } from "./InviteClient";
import { isNativeApp } from "../../../lib/native";

// A personal link is for one friend: it stays out of search results whatever the launch switch says, and the address is not passed on as a referrer.
export const metadata: Metadata = {
  title: "You are invited | Bubbles",
  description: "A friend invited you to Bubbles, a calm health companion that never diagnoses.",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

// The Android app's static export needs every dynamic route to list its params: one placeholder satisfies it. Undefined on the website.
export const generateStaticParams = isNativeApp ? async () => [{ code: "_" }] : undefined;

export default async function InvitePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <InviteClient code={code} />;
}
