import type { Metadata } from "next";
import { Suspense } from "react";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { CalmClient } from "./CalmClient";

export const metadata: Metadata = {
  title: "Calm | Bubbles",
  description: "Slow breathing, a wind-down for the evening and soft sleep sounds.",
};

export default function CalmPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <Suspense>
          <CalmClient />
        </Suspense>
      </ApiProvider>
    </AuthProvider>
  );
}
