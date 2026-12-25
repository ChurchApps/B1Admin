export interface ProviderLocation {
  providerId: string;
  providerPath: string;
  providerContentPath: string;
}

type ProviderItemType = "providerSection" | "providerPresentation" | "providerFile";

/** One picked row from the External Item picker; the dialog collects several and imports them together. */
export interface ProviderItemSelection {
  actionId: string;
  actionName: string;
  seconds?: number;
  providerId?: string;
  itemType: ProviderItemType;
  image?: string;
  mediaUrl?: string;
  providerPath?: string;
  providerContentPath?: string;
}

/** Stable identity for a selection so the same row toggles off again, even across folders and providers. */
export const selectionKey = (s: Omit<ProviderItemSelection, "actionName">): string =>
  [s.itemType, s.providerId || "", s.providerPath || "", s.providerContentPath || "", s.actionId].join("|");

export interface ActionSelectorProps {
  open: boolean;
  onClose: () => void;
  /** Fires once with every ticked item when the user presses Import. */
  onImport: (items: ProviderItemSelection[]) => void;
  /** Provider-defined path to the leaf folder whose contents should be offered as actions. */
  contentPath?: string;
  /** Provider ID for the associated content */
  providerId?: string;
  /** Ministry ID for auth */
  ministryId?: string;
}
