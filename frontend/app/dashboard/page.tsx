import type { Metadata } from "next";
import { Suspense } from "react";
import { AuthProvider, ApiProvider } from "../../components/Providers";
import { DashboardClient } from "./dashboard/DashboardClient";

export const metadata: Metadata = {
  title: "Today | Bubbles",
  description: "What matters today, your signals this week, and what's coming up, from your own logs.",
};

export default function DashboardPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        {/* the open place or panel lives in the address (?area=sleep), so the client reads the search params */}
        <Suspense fallback={null}>
          <DashboardClient />
        </Suspense>
      </ApiProvider>
    </AuthProvider>
  );
}
