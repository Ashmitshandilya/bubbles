import type { Metadata } from "next";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { WrappedClient } from "./WrappedClient";

export const metadata: Metadata = {
  title: "Your Wrapped | Bubbles",
  description: "A look back at your days with Bubbles, from your own logs.",
};

export default function WrappedPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <WrappedClient />
      </ApiProvider>
    </AuthProvider>
  );
}
