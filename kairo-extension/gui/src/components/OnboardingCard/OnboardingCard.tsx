import { OnboardingModes } from "core/protocol/core";
import { ConnectKairo } from "../../kairo/ConnectKairo";

export interface OnboardingCardState {
  show?: boolean;
  activeTab?: OnboardingModes;
}

interface OnboardingCardProps {
  isDialog?: boolean;
}

export function OnboardingCard(_props: OnboardingCardProps) {
  return <ConnectKairo />;
}
