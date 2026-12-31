import { CheckIcon, ChevronDownIcon } from "@heroicons/react/24/outline";
import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from "../components/ui";
import { useAppDispatch, useAppSelector } from "../redux/hooks";
import { setApprovalMode } from "../redux/slices/uiSlice";
import { ApprovalMode } from "./approval";

const MODES: [ApprovalMode, string, string][] = [
  ["ask", "Ask", "Asks before changing files or running commands"],
  ["autoEdit", "Auto edit", "Changes files without asking"],
  ["autoAll", "Auto all", "Also runs commands. Still asks before delete or git push"],
];

export function ApprovalSelect() {
  const dispatch = useAppDispatch();
  const mode = useAppSelector((store) => store.ui.approvalMode ?? "ask");
  const sessionMode = useAppSelector((store) => store.session.mode);
  if (sessionMode !== "agent") return null;

  return (
    <Listbox value={mode} onChange={(next: ApprovalMode) => dispatch(setApprovalMode(next))}>
      <div className="relative">
        <ListboxButton
          className={`bg-lightgray/20 gap-1 rounded-full border-none px-1.5 py-0.5 hover:brightness-110 ${mode === "autoAll" ? "text-warning" : "text-description"}`}
        >
          <span>{MODES.find(([value]) => value === mode)?.[1]}</span>
          <ChevronDownIcon className="h-2 w-2 flex-shrink-0" aria-hidden="true" />
        </ListboxButton>
        <ListboxOptions className="min-w-48 max-w-64">
          {MODES.map(([value, label, hint]) => (
            <ListboxOption key={value} value={value}>
              <div className="flex flex-col">
                <span className={value === "autoAll" ? "text-warning" : ""}>{label}</span>
                <span className="text-description-muted whitespace-normal text-xs">{hint}</span>
              </div>
              <CheckIcon className={`ml-auto h-3 w-3 flex-shrink-0 ${mode === value ? "" : "opacity-0"}`} />
            </ListboxOption>
          ))}
        </ListboxOptions>
      </div>
    </Listbox>
  );
}
