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

function RoomCard({ room, line, own }: { room: Room; line: string | undefined; own: boolean }) {
  return (
    <li className={`${CARD} room`} data-room={room.id} data-own={own || undefined}>
      <h2 className="m-0 font-display text-h3 text-ink">{room.title}</h2>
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
