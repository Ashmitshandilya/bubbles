import * as React from "react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { CRISIS_NOTE } from "../app/mind/copy";

// vitest compiles JSX with the classic runtime (tsconfig has jsx: "preserve"), so components expect `React` in scope.
(globalThis as { React?: typeof React }).React = React;

import { LockHelp, LockScreen } from "./LockScreen";

const screen = () => renderToStaticMarkup(createElement(LockScreen, { fetchBubbles: async () => new Response("{}"), onUnlocked: () => {}, onGone: () => {}, signOut: async () => {} }));

describe("the lock screen never hides help", () => {
  it("shows the crisis words and both numbers as call links without unlocking", () => {
    const html = screen();
    expect(html).toContain("Get help now");
    expect(html).toContain(CRISIS_NOTE.replace(/'/g, "&#x27;"));
    expect(html).toContain('href="tel:112"');
    expect(html).toContain('href="tel:14416"');
    expect(html).toContain("Call 112");
    expect(html).toContain("Call Tele-MANAS 14416");
  });

  it("keeps the help section on its own, so it can sit anywhere the lock can", () => {
    const html = renderToStaticMarkup(createElement(LockHelp));
    expect(html).toContain("Get help now");
    expect(html).toContain('href="tel:112"');
  });

  it("is a modal dialog with an unlock button and a way back in that does not need the device check", () => {
    const html = screen();
    expect(html).toContain("<dialog");
    expect(html).toContain("Bubbles is locked");
    expect(html).toContain(">Unlock<");
    expect(html).toContain("Sign in again");
  });

  it("has no em-dashes in what a person reads", () => {
    expect(screen()).not.toContain("—");
  });
});
