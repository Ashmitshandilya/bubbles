import { Metadata } from "next";
import { AuthProvider, ApiProvider } from "../../components/Providers";
import { FastingClient } from "./FastingClient";

export const metadata: Metadata = {
  title: "Fasting | Bubbles",
  description: "Mark your fasts and festivals, so Bubbles reads those days as fasting days.",
};

export default function FastingPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <FastingClient />
      </ApiProvider>
    </AuthProvider>
  );
}
