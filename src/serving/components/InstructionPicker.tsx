import { useEffect, useRef, useState, type ReactNode } from "react";
import { Box, Breadcrumbs, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Link, Stack, Typography } from "@mui/material";
import { ArrowBack as ArrowBackIcon } from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import { getProvider, type ContentFile, type ContentFolder, type InstructionItem, type Instructions } from "@churchapps/content-providers";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { useProviderBrowser } from "../hooks/useProviderBrowser";
import { fetchServingProviderInstructions } from "../servingProviders";
import type { ProviderLocation } from "./ActionSelectorHelpers";
import { BrowseGrid } from "./BrowseGrid";
import { InstructionTree } from "./InstructionTree";
import { ProviderChipSelector } from "./ProviderChipSelector";

interface Props {
  open: boolean;
  onClose: () => void;
  kind: "actions" | "lesson";
  providerId?: string;
  providerPath?: string;
  ministryId?: string;
  onInstruction: (item: InstructionItem, location: ProviderLocation) => void;
  onFile: (file: ContentFile, location: ProviderLocation) => void;
  isSelected?: (item: InstructionItem, location: ProviderLocation) => boolean;
  isFileSelected?: (file: ContentFile, location: ProviderLocation) => boolean;
  actions?: ReactNode;
}

const singleChildSections = (instructions: Instructions | null) => {
  const expanded = new Set<string>();
  let items = instructions?.items;
  while (items?.length === 1) {
    const item = items[0];
    const id = item.relatedId || item.id;
    if (id) expanded.add(id);
    items = item.children;
  }
  return expanded;
};

export const InstructionPicker = ({ open, onClose, kind, providerId, providerPath, ministryId, onInstruction, onFile, isSelected, isFileSelected, actions }: Props) => {
  const browser = useProviderBrowser({ ministryId, defaultProviderId: providerId || "", includeFiles: true });
  const [instructions, setInstructions] = useState<Instructions | null>(null);
  const [expandedSections, setExpandedSections] = useState(new Set<string>());
  const [browseOther, setBrowseOther] = useState(false);
  const request = useRef(0);
  const lesson = kind === "lesson";
  const associated = !!providerPath && !browseOther;

  const clearInstructions = () => {
    request.current++;
    setInstructions(null);
    setExpandedSections(new Set());
  };

  const loadInstructions = async (path: string, id: string) => {
    const provider = getProvider(id);
    if (!provider) return;
    const sequence = ++request.current;
    browser.setLoading(true);
    try {
      const result = await fetchServingProviderInstructions(id, path, provider.requiresAuth ? ministryId : undefined);
      if (sequence !== request.current) return;
      setInstructions(result || null);
      if (lesson) setExpandedSections(singleChildSections(result || null));
    } catch (error) {
      if (sequence !== request.current) return;
      console.error("Error loading instructions:", error);
      setInstructions(null);
    } finally {
      if (sequence === request.current) browser.setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) {
      clearInstructions();
      setBrowseOther(false);
      browser.reset();
      return;
    }
    void browser.loadLinkedProviders();
    if (associated) void loadInstructions(providerPath, providerId || "");
    else void browser.loadContent("");
    return () => { request.current++; };
  }, [open, associated, providerId, providerPath, ministryId]);

  const supportsInstructions = !!getProvider(browser.selectedProviderId)?.capabilities?.instructions;
  const showFolderInstructions = (folder: ContentFolder) => supportsInstructions && !!folder.isLeaf;

  const openFolder = (folder: ContentFolder) => {
    clearInstructions();
    if (!showFolderInstructions(folder)) return browser.navigateToFolder(folder);
    browser.setCurrentPath(folder.path);
    browser.setBreadcrumbTitles(previous => [...previous, folder.title]);
    void loadInstructions(folder.path, browser.selectedProviderId);
  };

  const goBack = () => {
    clearInstructions();
    if (instructions || browser.currentPath) browser.navigateBack();
    else if (providerPath) {
      setBrowseOther(false);
      browser.setSelectedProviderId(providerId || "");
    }
  };

  const toggleSection = (id: string) => {
    setExpandedSections(previous => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const location = (indices: number[]): ProviderLocation => ({
    providerId: associated ? providerId || "" : browser.selectedProviderId,
    providerPath: associated ? providerPath : browser.currentPath,
    providerContentPath: indices.join(".")
  });

  const tree = (
    <InstructionTree
      items={instructions?.items || []}
      expandedSections={expandedSections}
      onToggleExpanded={toggleSection}
      onSelect={(item, indices) => onInstruction(item, location(indices))}
      excludeHeaders={!lesson}
      excludeActions={lesson}
      isSelected={isSelected && ((item, indices) => isSelected(item, location(indices)))}
    />
  );
  const loading = <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}><CircularProgress /></Box>;
  const footer = actions || <DialogActions><Button onClick={onClose}>{Locale.label("common.cancel")}</Button></DialogActions>;
  const empty = (message: string) => <Box sx={{ textAlign: "center", py: 4 }}><Typography color="text.secondary">{message}</Typography></Box>;
  const contentName = (fallback: string) => (
    <Typography component="span" sx={{ fontWeight: 600, ml: 1, color: "primary.main" }}>
      {instructions?.name || fallback}
    </Typography>
  );

  if (associated) {
    return (
      <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
        <DialogTitle>{lesson ? Locale.label("plans.lessonHeaderSelector.title") || "Add Lesson Content" : Locale.label("plans.actionSelector.selectAction") || "Select Action"}</DialogTitle>
        <DialogContent>
          <Box sx={{ py: 1 }}>
            <Stack direction="row" alignItems="center" justifyContent="space-between" sx={{ mb: 2 }}>
              <Typography variant="body2" color="text.secondary">
                {lesson
                  ? Locale.label("plans.lessonHeaderSelector.description") || "Select a header or section to add to your plan."
                  : <>{Locale.label("plans.actionSelector.fromAssociatedLesson") || "From associated lesson:"}{contentName(Locale.label("plans.actionSelector.fallbackLoading"))}</>}
              </Typography>
              <Button size="small" onClick={() => { clearInstructions(); setBrowseOther(true); }}>
                {Locale.label("plans.lessonSelector.browseOtherProviders") || "Browse Other Providers"}
              </Button>
            </Stack>
          </Box>
          {browser.loading ? loading : lesson && !instructions?.items?.length
            ? empty(Locale.label("plans.lessonHeaderSelector.noContent") || "No lesson content available")
            : tree}
        </DialogContent>
        {footer}
      </Dialog>
    );
  }

  const renderContent = () => {
    if (!browser.isCurrentProviderLinked && browser.currentProviderInfo?.requiresAuth) {
      return empty(Locale.label("plans.lessonSelector.linkProviderFirst") || "Please link this provider in ministry settings to browse content.");
    }
    if (browser.loading) return loading;
    if (instructions) {
      return (
        <Box>
          <Box sx={{ py: 1, mb: 2 }}>
            <Typography variant="body2" color="text.secondary">
              {lesson ? Locale.label("plans.lessonHeaderSelector.description") || "Select a header or section to add:" : Locale.label("plans.actionSelector.fromAssociatedLesson") || "From:"}
              {contentName(Locale.label("plans.actionSelector.fallbackContent"))}
            </Typography>
          </Box>
          {tree}
        </Box>
      );
    }
    if (!browser.currentItems.length && !browser.currentFiles.length) {
      return empty(lesson ? Locale.label("plans.lessonHeaderSelector.noContent") || "No content available" : Locale.label("plans.actionSelector.noContent"));
    }
    return (
      <BrowseGrid
        folders={browser.currentItems}
        files={browser.currentFiles}
        isLeafFolder={showFolderInstructions}
        onFolderClick={openFolder}
        onFileClick={(file, indices) => onFile(file, location(indices))}
        isFileSelected={isFileSelected && ((file, indices) => isFileSelected(file, location(indices)))}
      />
    );
  };

  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle>
        <Stack direction="row" alignItems="center" spacing={1}>
          {(browser.currentPath || providerPath) && <AppIconButton label={Locale.label("common.back")} icon={<ArrowBackIcon />} onClick={goBack} />}
          <span>{lesson ? Locale.label("plans.lessonHeaderSelector.selectContent") || "Select Lesson Content" : Locale.label("plans.actionSelector.selectExternalItem") || "Select External Item"}</span>
        </Stack>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <ProviderChipSelector
            selectedProviderId={browser.selectedProviderId}
            onProviderChange={(id) => { clearInstructions(); void browser.changeProvider(id); }}
            availableProviders={browser.availableProviders}
            linkedProviders={browser.linkedProviders}
            showAllProviders={browser.showAllProviders}
            onShowAll={() => browser.setShowAllProviders(true)}
            isCurrentProviderLinked={browser.isCurrentProviderLinked}
            currentProviderRequiresAuth={!!browser.currentProviderInfo?.requiresAuth}
          />
          <Breadcrumbs aria-label="breadcrumb">
            {browser.breadcrumbItems.map((item, index) => index === browser.breadcrumbItems.length - 1
              ? <Typography key={index} color="text.primary">{item.label}</Typography>
              : (
                <Link key={index} component="button" variant="body2" onClick={() => { clearInstructions(); item.onClick?.(); }} underline="hover" color="inherit">
                  {item.label}
                </Link>
              ))}
          </Breadcrumbs>
          {renderContent()}
        </Stack>
      </DialogContent>
      {footer}
    </Dialog>
  );
};
