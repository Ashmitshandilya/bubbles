"use client";

// The "Read a report" button on the Labs page. The sheet it opens (ReaderSheet.tsx) is loaded the first time the button is tapped.

import dynamic from "next/dynamic";
import { useState } from "react";

const ReaderSheet = dynamic(() => import("./ReaderSheet"), { ssr: false });

export function ReadReport() {
  const [open, setOpen] = useState(false);
  const [wanted, setWanted] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => {
          setWanted(true);
          setOpen(true);
        }}
        className="bubbles-press inline-flex min-h-[52px] w-full items-center justify-center gap-2 rounded-full border border-line bg-surface px-6 text-body font-extrabold text-default sm:w-auto"
      >
        Read a report
      </button>
      {wanted && <ReaderSheet open={open} onClose={() => setOpen(false)} />}
    </>
  );
}
