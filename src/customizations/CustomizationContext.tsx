import React from "react";
import { Locale } from "@churchapps/apphelper";
import { useQuery } from "@tanstack/react-query";
import { Alert, Box, Button, IconButton, Link, Snackbar } from "@mui/material";
import { Close as CloseIcon } from "@mui/icons-material";
import { Link as RouterLink, useLocation } from "react-router-dom";
import {
  resolveObjectFields,
  resolveScreen,
  resolveTable,
  type BuiltInColumnMeta,
  type CustomFieldDefinition,
  type EntityType,
  type MergedCustomization,
  type ResolvedScreen,
  type ResolvedTable
} from "@churchapps/customizations";
import { currentChurchId } from "./scope";
import type { ActiveCustomizations, ActivePack } from "./types";

export const SAFE_MODE_STORAGE_KEY = "b1admin-customizations-safemode";
/** Prefix of the active-customizations query; invalidating it matches every church's entry. */
export const ACTIVE_CUSTOMIZATIONS_QUERY_KEY = ["/customizations/active", "MembershipApi"] as const;
/** The active-customizations query for the signed-in church (the church id keeps churches from sharing a cache entry). */
export const activeCustomizationsQueryKey = () => [...ACTIVE_CUSTOMIZATIONS_QUERY_KEY, currentChurchId()] as const;

export const EMPTY_MERGED: MergedCustomization = Object.freeze({ packIds: [], allowedHosts: [], objects: {}, screens: {}, tables: {} }) as MergedCustomization;

type ToastSeverity = "success" | "info" | "warning" | "error";

export interface CustomizationContextValue {
  packs: ActivePack[];
  /** Every enabled pack merged; empty in Safe Mode or when loading failed. */
  merged: MergedCustomization;
  /** True when at least one pack is active and Safe Mode is off. */
  active: boolean;
  isLoading: boolean;
  safeMode: boolean;
  setSafeMode: (on: boolean) => void;
  refetch: () => void;
  resolveScreen: (screenId: string) => ResolvedScreen;
  resolveTable: (tableId: string, builtInColumns?: (BuiltInColumnMeta | string)[]) => ResolvedTable;
  getObjectFields: (entityType: EntityType) => CustomFieldDefinition[];
  allowedHosts: string[];
  notify: (message: string, severity?: ToastSeverity) => void;
}

const fallback: CustomizationContextValue = {
  packs: [],
  merged: EMPTY_MERGED,
  active: false,
  isLoading: false,
  safeMode: false,
  setSafeMode: () => {},
  refetch: () => {},
  resolveScreen: (screenId) => resolveScreen(EMPTY_MERGED, screenId),
  resolveTable: (tableId, cols) => resolveTable(EMPTY_MERGED, tableId, cols),
  getObjectFields: () => [],
  allowedHosts: [],
  notify: () => {}
};

const CustomizationContext = React.createContext<CustomizationContextValue>(fallback);

const readStoredSafeMode = () => {
  try {
    return window.localStorage.getItem(SAFE_MODE_STORAGE_KEY) === "true";
  } catch {
    return false;
  }
};

export const CustomizationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const urlSafeMode = new URLSearchParams(location.search).get("safeMode") === "1";
  const [storedSafeMode, setStoredSafeMode] = React.useState<boolean>(readStoredSafeMode);
  const [bannerDismissed, setBannerDismissed] = React.useState(false);
  const [toast, setToast] = React.useState<{ message: string; severity: ToastSeverity } | null>(null);
  const safeMode = urlSafeMode || storedSafeMode;

  // retry: false — a failing or missing endpoint just means no customizations; B1Admin renders as normal.
  const query = useQuery<ActiveCustomizations>({ queryKey: [...activeCustomizationsQueryKey()], staleTime: 5 * 60 * 1000, retry: false });

  const setSafeMode = React.useCallback((on: boolean) => {
    try {
      if (on) window.localStorage.setItem(SAFE_MODE_STORAGE_KEY, "true");
      else window.localStorage.removeItem(SAFE_MODE_STORAGE_KEY);
    } catch { /* storage unavailable */ }
    setStoredSafeMode(on);
    setBannerDismissed(false);
    if (!on && urlSafeMode) {
      const params = new URLSearchParams(window.location.search);
      params.delete("safeMode");
      const search = params.toString();
      window.history.replaceState(window.history.state, "", window.location.pathname + (search ? "?" + search : "") + window.location.hash);
      window.location.reload();
    }
  }, [urlSafeMode]);

  const packs = React.useMemo(() => (query.isError ? [] : query.data?.packs || []), [query.data, query.isError]);
  const loadedMerged = query.isError ? undefined : query.data?.merged;
  const merged = React.useMemo<MergedCustomization>(() => {
    if (safeMode || !loadedMerged || typeof loadedMerged !== "object") return EMPTY_MERGED;
    return {
      packIds: loadedMerged.packIds || [],
      allowedHosts: loadedMerged.allowedHosts || [],
      objects: loadedMerged.objects || {},
      screens: loadedMerged.screens || {},
      tables: loadedMerged.tables || {}
    };
  }, [loadedMerged, safeMode]);

  const notify = React.useCallback((message: string, severity: ToastSeverity = "success") => setToast({ message, severity }), []);
  const refetch = React.useCallback(() => { query.refetch(); }, [query]);

  const value = React.useMemo<CustomizationContextValue>(() => ({
    packs,
    merged,
    active: merged.packIds.length > 0,
    isLoading: query.isLoading,
    safeMode,
    setSafeMode,
    refetch,
    resolveScreen: (screenId) => resolveScreen(merged, screenId),
    resolveTable: (tableId, cols) => resolveTable(merged, tableId, cols),
    getObjectFields: (entityType) => resolveObjectFields(merged, entityType),
    allowedHosts: merged.allowedHosts,
    notify
  }), [packs, merged, query.isLoading, safeMode, setSafeMode, refetch, notify]);

  return (
    <CustomizationContext.Provider value={value}>
      {safeMode && !bannerDismissed && (
        <Box sx={{ position: "fixed", top: 8, left: "50%", transform: "translateX(-50%)", zIndex: (theme) => theme.zIndex.snackbar, maxWidth: "calc(100% - 32px)" }}>
          <Alert
            severity="info"
            data-testid="customizations-safe-mode-banner"
            sx={{ boxShadow: 2, alignItems: "center" }}
            action={(
              <>
                <Button color="inherit" size="small" onClick={() => setSafeMode(false)} data-testid="exit-safe-mode-btn">{Locale.label("customizations.exitSafeMode")}</Button>
                <IconButton color="inherit" size="small" aria-label={Locale.label("customizations.dismiss")} onClick={() => setBannerDismissed(true)}><CloseIcon fontSize="small" /></IconButton>
              </>
            )}>
            {Locale.label("customizations.paused")}{" "}
            <Link component={RouterLink} to="/settings#customizations" color="inherit" underline="always">{Locale.label("customizations.manage")}</Link>
          </Alert>
        </Box>
      )}
      {children}
      <Snackbar open={!!toast} autoHideDuration={4000} onClose={() => setToast(null)} anchorOrigin={{ vertical: "bottom", horizontal: "center" }}>
        {toast ? <Alert severity={toast.severity} variant="filled" onClose={() => setToast(null)} data-testid="customization-toast">{toast.message}</Alert> : undefined}
      </Snackbar>
    </CustomizationContext.Provider>
  );
};

export const useCustomizations = () => React.useContext(CustomizationContext);
