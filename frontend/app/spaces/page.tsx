import { Metadata } from "next";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { SpacesClient } from "./SpacesClient";

export const metadata: Metadata = {
  title: "Spaces | Bubbles",
  description: "The tools you chose, each with one true line from your own logs.",
};

export default function SpacesPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <SpacesClient />
      </ApiProvider>
    </AuthProvider>
  );
}
