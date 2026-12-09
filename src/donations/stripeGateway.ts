// Gateways the Api can list past transactions for (its listReplayEvents); the gateway list carries no capability flag.
const IMPORT_PROVIDERS = ["stripe", "kingdomfunding"];

// Import Missing Gifts (the Batches link, the secondary menu item) shows only when a church gateway can list its past transactions.
export const canImportMissingGifts = (gateways?: { provider?: string }[] | null) => (gateways || []).some((g) => IMPORT_PROVIDERS.includes((g?.provider || "").toLowerCase()));
