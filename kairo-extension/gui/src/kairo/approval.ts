import { ToolPolicy } from "@continuedev/terminal-security";

export type ApprovalMode = "ask" | "autoEdit" | "autoAll";

const FILE_TOOLS = new Set([
  "create_new_file",
  "edit_existing_file",
  "single_find_and_replace",
  "multi_edit",
  "create_rule_block",
]);

// Commands that delete or publish still ask, even in Auto all. A safety net, not a sandbox.
const RISKY_COMMAND =
  /\b(rm|rmdir|rd|del|erase|ri|remove-item|format|shutdown)\b|\bgit\b[^;&|\n]*\b(push|reset|clean|checkout|restore|rebase)\b|\b(npm|pnpm|yarn)\s+publish\b/i;

export const isRiskyCommand = (command: unknown) =>
  typeof command === "string" && RISKY_COMMAND.test(command);

/** The permission to start from, before the checks that can only make it stricter. */
export function approvalPolicy(
  mode: ApprovalMode,
  toolName: string,
  args: { command?: unknown } | undefined,
  chosen: ToolPolicy,
): ToolPolicy {
  if (chosen === "disabled") return "disabled";
  if (toolName === "run_terminal_command" && isRiskyCommand(args?.command)) {
    return "allowedWithPermission";
  }
  if (mode === "autoAll") return "allowedWithoutPermission";
  if (mode === "autoEdit" && FILE_TOOLS.has(toolName)) {
    return "allowedWithoutPermission";
  }
  return chosen;
}

export const autoAcceptsEdits = (mode: ApprovalMode) => mode !== "ask";
