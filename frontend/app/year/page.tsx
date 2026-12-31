import { Metadata } from "next";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { YearClient } from "./YearClient";

export const metadata: Metadata = {
  title: "Your year | Bubbles",
  description: "Your year's focus, your goals and this week's plan.",
  robots: { index: false },
};

export default function YearPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <YearClient />
      </ApiProvider>
    </AuthProvider>
  );
}
