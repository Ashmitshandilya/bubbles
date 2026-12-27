"use client";

import { HubPage, PageHead } from "../../components/hub/HubKit";
import { CycleProvider } from "../../components/cycle/CycleContext";
import { CycleTabs } from "../../components/cycle/CycleTabs";
import { CycleOffCard } from "../../components/cycle/CycleMenuChoice";

export function CycleClient() {
  return (
    <HubPage title="Cycle">
      <CycleProvider>
        <div className="mb-5 print:hidden">
          <PageHead eyebrow="Private" title="Your cycle" />
        </div>
        <CycleOffCard />
        <CycleTabs />
      </CycleProvider>
    </HubPage>
  );
}
