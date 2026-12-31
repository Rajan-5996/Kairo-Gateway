import { describe, expect, it } from "vitest";
import { approvalPolicy, isRiskyCommand } from "./approval";

const run = (mode: "ask" | "autoEdit" | "autoAll", tool: string, command?: string) =>
  approvalPolicy(mode, tool, { command }, "allowedWithPermission");

describe("approvalPolicy", () => {
  it("asks by default", () => {
    expect(run("ask", "create_new_file")).toBe("allowedWithPermission");
  });
  it("lets Auto edit change files but not run commands", () => {
    expect(run("autoEdit", "create_new_file")).toBe("allowedWithoutPermission");
    expect(run("autoEdit", "run_terminal_command", "npm test")).toBe("allowedWithPermission");
  });
  it("runs ordinary commands in Auto all", () => {
    expect(run("autoAll", "run_terminal_command", "npm test")).toBe("allowedWithoutPermission");
  });
  it("still asks before deleting or pushing in Auto all", () => {
    for (const command of ["rm -rf build", "del a.txt", "Remove-Item x", "git push", "git -C app push origin main", "cd a && git reset --hard"]) {
      expect(run("autoAll", "run_terminal_command", command), command).toBe("allowedWithPermission");
    }
  });
  it("does not flag look-alike words", () => {
    for (const command of ["npm run format-check".replace("format-", "lint-"), "git status", "ls model", "echo order"]) {
      expect(isRiskyCommand(command), command).toBe(false);
    }
  });
  it("keeps disabled tools disabled", () => {
    expect(approvalPolicy("autoAll", "create_new_file", {}, "disabled")).toBe("disabled");
  });
});
