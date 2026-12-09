"use client";

// One fixed line on Today while Wrapped is open (15 December to 31 January), until this browser has opened it once. Fixed wording, no data read.

import { Row, Rows, Section } from "../../../components/pearl";
import { useWrappedOpen } from "../../wrapped/useWrappedOpen";

export function WrappedLine() {
  const open = useWrappedOpen();
  if (!open || open.seen) return null;
  return (
    <Section label="Your year">
      <Rows>
        <Row label={`Your Bubbles Wrapped ${open.year} is open`} value="Take a look" href="/wrapped" />
      </Rows>
    </Section>
  );
}
