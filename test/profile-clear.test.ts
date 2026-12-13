import { expect, test } from "bun:test";
import { clearStoredProfile, PROFILE_KEY } from "../src/profile";
function storageDuring(storage: unknown, action: () => void) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { value: storage, configurable: true });
  try { action(); } finally {
    if (previous) Object.defineProperty(globalThis, "localStorage", previous);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}
test("Clear removes only its saved profile and keeps its void contract without a read", () => {
  const bytes = new Map([[PROFILE_KEY, "saved bytes"], ["other", "unrelated"]]);
  storageDuring({ removeItem: (key: string) => { bytes.delete(key); }, getItem: () => { throw new Error("read refused"); } }, () => {
    expect(clearStoredProfile()).toBeUndefined();
    expect(bytes.has(PROFILE_KEY)).toBe(false); expect(bytes.get("other")).toBe("unrelated");
  });
});
test("Clear propagates the original refusal without removing stored bytes", () => {
  const bytes = new Map([[PROFILE_KEY, "saved bytes"]]);
  const failure = new Error("removal refused");
  storageDuring({ removeItem: () => { throw failure; } }, () => {
    let caught: unknown;
    try { clearStoredProfile(); } catch (error) { caught = error; }
    expect(caught).toBe(failure); expect(bytes.get(PROFILE_KEY)).toBe("saved bytes");
  });
});
test("Clear propagates an inaccessible storage error for the UI to handle", () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("storage unavailable"); } });
  try { expect(() => clearStoredProfile()).toThrow("storage unavailable"); }
  finally { if (previous) Object.defineProperty(globalThis, "localStorage", previous); else Reflect.deleteProperty(globalThis, "localStorage"); }
});
