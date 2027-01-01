import { describe, expect, it } from "vitest";
import { fitsMode } from "./models";

describe("fitsMode", () => {
  it("gives Agent only coding models", () => {
    expect(fitsMode("GPT-5.5", "agent")).toBe(true);
    expect(fitsMode("GPT-5.4 nano", "agent")).toBe(false);
  });
  it("keeps coding models out of Chat and Plan", () => {
    for (const mode of ["chat", "plan"]) {
      expect(fitsMode("GPT-5.5", mode)).toBe(false);
      expect(fitsMode("DomoGPT - Medium v3", mode)).toBe(true);
    }
  });
  it("offers the app's own choice everywhere", () => {
    expect(fitsMode("domo-chat-model", "agent")).toBe(true);
    expect(fitsMode("domo-chat-model", "chat")).toBe(true);
    expect(fitsMode("kairo-local", "agent")).toBe(true);
    expect(fitsMode("kairo-local", "chat")).toBe(true);
  });
});
