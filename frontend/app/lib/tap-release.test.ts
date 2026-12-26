import { describe, expect, it, vi } from "vitest";
import { releaseTappedLink } from "./tap-release";

const tap = (over: Partial<MouseEvent> = {}) => {
  const blur = vi.fn();
  releaseTappedLink({ detail: 1, button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target: { closest: () => ({ blur }) }, ...over } as unknown as MouseEvent);
  return blur;
};

describe("releaseTappedLink", () => {
  it("lets go of a tapped link", () => expect(tap()).toHaveBeenCalled());
  it("keeps focus for a keyboard press", () => expect(tap({ detail: 0 })).not.toHaveBeenCalled());
  it("keeps focus when the link opens elsewhere", () => {
    expect(tap({ ctrlKey: true })).not.toHaveBeenCalled();
    expect(tap({ button: 1 })).not.toHaveBeenCalled();
  });
});
