import { Metadata } from "next";
import { ApiProvider, AuthProvider } from "../../components/Providers";
import { ChallengesClient } from "./ChallengesClient";

export const metadata: Metadata = {
  title: "Challenges with friends | Bubbles",
  description: "A small, private week of done or not yet marks with two to five friends.",
};

export default function ChallengesPage() {
  return (
    <AuthProvider>
      <ApiProvider>
        <ChallengesClient />
      </ApiProvider>
    </AuthProvider>
  );
}
