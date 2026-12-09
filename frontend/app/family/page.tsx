import { Metadata } from "next";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { FamilyClient } from "./FamilyClient";

export const metadata: Metadata = {
  title: "Caring for a parent | Bubbles",
  description: "A small, separate record for a parent or another older relative, and a clear summary to bring to their doctor.",
};

export default function FamilyPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <FamilyClient />
      </ApiProvider>
    </AuthProvider>
  );
}
