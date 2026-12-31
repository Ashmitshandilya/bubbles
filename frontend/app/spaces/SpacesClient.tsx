"use client";

import Link from "next/link";
import { useExperience } from "../../components/Providers";
import { CARD, HubPage, Icon, PageHead, useBubblesQuery } from "../../components/hub/HubKit";
import { TODAY_PATH, readBundle } from "../dashboard/dashboard/bundle";
import { roomsFor, type Room } from "../lib/places";
import { liveLines } from "./live";
import type { Overview } from "../lib/cycle-types";

export function SpacesClient() {
  return (
    <HubPage title="Spaces">
      <Spaces />
    </HubPage>
  );
}

function Spaces() {
  const { experience } = useExperience();
  // The same read Today makes, so it is usually already here. The rooms never wait for it.
  const [today] = useBubblesQuery<unknown>(TODAY_PATH);
  const lines = today.status === "ready" ? liveLines(readBundle(today.data), new Date()) : {};
  const { main, also } = roomsFor(experience);
  // How many people share with you; if it can't be read, the row just says what partner sharing is.
  const [shares] = useBubblesQuery<{ shares: unknown[] }>("/partner-sharing/shared-with-me");
  const sharing = shares.status === "ready" && Array.isArray(shares.data.shares) ? shares.data.shares.length : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHead eyebrow="The tools you chose" title="Spaces" />
      <ul className="rooms bubbles-stagger">
        {main.map((room, i) => (
          <RoomCard key={room.id} room={room} line={lines[room.id]} own={i === 0} />
        ))}
      </ul>
      {also.length > 0 && (
        <section aria-labelledby="also-title">
          <h2 id="also-title" className="pearl-eyebrow">Also here</h2>
          <ul className="rows">
            {also.map((room) => (
              <li key={room.id}>
                <Link href={room.action.href} className="row">
                  <span className="min-w-0 flex-1">
                    <span className="row-name">{room.title}</span>
                    <span className="row-hint">{room.id === "partner" && sharing > 0 ? (sharing === 1 ? "1 person shares with you" : `${sharing} people share with you`) : room.about}</span>
                  </span>
                  <Icon id="arrow" size={16} />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

// One line icon per room, in a tinted circle like Today's tiles (Life OS remake), so the rooms can be told apart at a glance.
const ROOM_ICON: Record<string, string> = {
  cycle: "M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6z",
  care: "M9 3h6v4h4v6h-4v4H9v-4H5V7h4z",
  calm: "M3 12c2-3 4-3 6 0s4 3 6 0 4-3 6 0M3 17c2-3 4-3 6 0s4 3 6 0 4-3 6 0",
  mind: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM8.5 14.5a4.5 4.5 0 0 0 7 0M9 10h.01M15 10h.01",
  fitness: "M3 12h4l3-7 4 14 3-7h4",
  orbit: "M9 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM23 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM9 12h6",
  family: "M4 11 12 4l8 7M6 10v10h12V10M10 20v-5h4v5",
  quit: "M5 19c0-8 6-14 15-14 0 9-6 15-14 15M5 19l7-7",
  year: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 12h.01",
  community: "M4 5h12v9H8l-4 4zM20 9v10l-3-3h-6",
};

function RoomIcon({ id }: { id: string }) {
  const d = ROOM_ICON[id];
  if (!d) return null;
  return (
    <span className="room-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" focusable="false"><path d={d} /></svg>
    </span>
  );
}

function RoomCard({ room, line, own }: { room: Room; line: string | undefined; own: boolean }) {
  return (
    <li className={`${CARD} room`} data-room={room.id} data-own={own || undefined}>
      <div className="room-head"><RoomIcon id={room.id} /><h2 className="m-0 font-display text-h3 text-ink">{room.title}</h2></div>
      <p className="room-line" data-private={line ? true : undefined}>{line ?? room.about}</p>
      {room.id === "cycle" && <CycleUrgent />}
      {room.links && (
        <ul className="room-links">
          {room.links.map((link) => (
            <li key={link.href}><Link href={link.href} className="room-link">{link.label}</Link></li>
          ))}
        </ul>
      )}
      <Link href={room.action.href} className="room-action bubbles-press" aria-label={`${room.action.label}, ${room.title}`}>
        {room.action.label}
      </Link>
    </li>
  );
}

/** The Cycle page's urgent message, also on its room, so it is seen without going in. Never veiled, never delayed. */
function CycleUrgent() {
  const [q] = useBubblesQuery<Overview>(`/cycle/overview?today=${new Date().toLocaleDateString("en-CA")}`);
  if (q.status !== "ready" || !q.data.urgent) return null;
  return <p role="alert" className="m-0 mt-2 text-body-sm font-bold text-ink">{q.data.urgent.message ?? "Please look at your Cycle page."}</p>;
}
