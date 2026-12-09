import { Metadata } from "next";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { QuitClient } from "./QuitClient";

export const metadata: Metadata = {
  title: "Quit | Bubbles",
  description: "A private plan to cut down or stop tobacco, alcohol or porn, with a kind answer for a slip.",
};

export default function QuitPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <QuitClient />
      </ApiProvider>
    </AuthProvider>
  );
}
