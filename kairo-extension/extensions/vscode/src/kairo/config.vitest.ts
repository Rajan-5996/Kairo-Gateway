import { describe, expect, it } from "vitest";
import * as YAML from "yaml";

import { buildConfig, MARKER } from "./config";

const ids = ["domo-chat-model", "GPT-5 mini", "GPT-5.4 nano", "domo-embedding-model", "Text Embedding 3 Large", "kairo-local"];

describe("buildConfig", () => {
  const text = buildConfig(ids, "k-test");
  const { models } = YAML.parse(text);
  const chat = models.filter((m: any) => m.roles.includes("chat")).map((m: any) => m.model);

  it("marks the file as written by Kairo", () => expect(text.startsWith(MARKER)).toBe(true));
  it("offers every working chat model, including new ones", () =>
    expect(chat).toEqual(["domo-chat-model", "GPT-5.4 nano", "kairo-local"]));
  it("names the on-device model and limits it to its window", () => {
    const local = models.find((m: any) => m.model === "kairo-local");
    expect(local.name).toBe("Kairo Local (on this computer)");
    expect(local.defaultCompletionOptions.contextLength).toBe(32768);
  });
  it("offers the on-device model even when the app does not list it", () =>
    expect(YAML.parse(buildConfig(["domo-chat-model"], "k")).models.map((m: any) => m.model))
      .toEqual(["domo-chat-model", "kairo-local"]));
  it("adds one autocomplete and one embedding model", () => {
    expect(models.filter((m: any) => m.roles.includes("autocomplete"))).toHaveLength(1);
    expect(models.filter((m: any) => m.roles.includes("embed"))).toHaveLength(1);
  });
  it("turns on the features that use embeddings", () =>
    expect(YAML.parse(text).context).toEqual([
      { provider: "codebase" },
      { provider: "folder" },
    ]));
  it("sends the header Kairo requires", () =>
    expect(models.every((m: any) => m.requestOptions.headers["X-Kairo-Client"] === "continue")).toBe(true));
});
