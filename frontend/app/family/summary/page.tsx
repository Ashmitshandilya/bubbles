import { Metadata } from "next";
import { Suspense } from "react";
import { ApiProvider, AuthProvider } from "../../../components/Providers";
import { SummaryClient } from "./SummaryClient";

export const metadata: Metadata = {
  title: "Summary for the doctor | Bubbles",
  description: "A printable summary of the notes you keep for someone you care for.",
};

export default function SummaryPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <Suspense fallback={<p style={{ padding: 24 }}>Opening the summary</p>}>
          <SummaryClient />
        </Suspense>
      </ApiProvider>
    </AuthProvider>
  );
}
