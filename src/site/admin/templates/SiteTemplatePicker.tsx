import React, { useEffect, useRef, useState } from "react";
import { Box, Button, MenuItem, TextField, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, Grid, Typography } from "@mui/material";
import { ApiHelper, ErrorMessages, Locale, UserHelper } from "@churchapps/apphelper";
import type { LinkInterface } from "@churchapps/helpers";
import type { GlobalStyleInterface } from "../../../helpers";
import { collections, withCalendar } from "./collections";
import { buildTemplateSection } from "./sectionTemplates";
import { getSectionDefs, siteTemplates, type SiteTemplateDef, type SiteTemplatePageDef } from "./siteTemplates";
import { SiteTemplatePreview } from "./SiteTemplatePreview";

interface Props {
  open: boolean;
  siteId?: string;
  onClose: () => void;
  updatedCallback: (firstCreatedPageId: string | null) => void;
}

interface PageSummary {
  id?: string;
  url?: string;
}

export const SiteTemplatePicker: React.FC<Props> = (props) => {
  const siteId = props.siteId || "";
  const [selected, setSelected] = useState<SiteTemplateDef | null>(null);
  const [existingPages, setExistingPages] = useState<PageSummary[]>([]);
  const [existingLinks, setExistingLinks] = useState<LinkInterface[]>([]);
  const [existingStyle, setExistingStyle] = useState<GlobalStyleInterface | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<string[]>([]);

  const [ready, setReady] = useState(false);
  const [phone, setPhone] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const [calendars, setCalendars] = useState<{ id: string; name: string }[]>([]);
  const [calendarId, setCalendarId] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const lastCard = useRef<string | null>(null);
  const galleryRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!props.open) return;
    let current = true;
    setSelected(null);
    setErrors([]);
    setReady(false);
    setExistingPages([]);
    setExistingLinks([]);
    setExistingStyle(null);
    setCalendarId("");
    setCalendars([]);
    lastCard.current = null;
    const query = siteId ? "siteId=" + encodeURIComponent(siteId) : "";
    Promise.all([
      ApiHelper.get("/pages" + (query ? "?" + query : ""), "ContentApi"),
      ApiHelper.get("/links?category=website" + (query ? "&" + query : ""), "ContentApi"),
      ApiHelper.get("/globalStyles" + (query ? "?" + query : ""), "ContentApi")
    ]).then(([pages, links, style]) => {
      if (!current) return;
      setExistingPages(pages || []);
      setExistingLinks(links || []);
      setExistingStyle(style || {});
      setReady(true);
    }).catch(() => { if (current) setErrors([Locale.label("site.siteTemplates.loadFailed")]); });
    return () => { current = false; };
  }, [props.open, siteId]);

  useEffect(() => {
    if (!props.open) return;
    if (!selected) {
      if (lastCard.current) galleryRef.current?.querySelector<HTMLButtonElement>('[data-testid="site-template-' + lastCard.current + '"]')?.focus();
      return;
    }
    titleRef.current?.focus();
    if (!collections.includes(selected)) return;
    let current = true;
    ApiHelper.get("/curatedCalendars", "ContentApi").then((data) => {
      if (current) setCalendars(data || []);
    }).catch(() => { if (current) setCalendars([]); });
    return () => { current = false; };
  }, [props.open, selected]);

  const label = (key: string) => Locale.label("site.siteTemplates." + key);
  const pageTitle = (p: SiteTemplatePageDef) => label("pages." + p.titleKey);
  const pageExists = (p: SiteTemplatePageDef) => existingPages.some((e) => e.url === p.url);

  const customPages = (template: SiteTemplateDef) => template.pages.filter((p) => p.sections?.length);
  const navOnlyPages = (template: SiteTemplateDef) => template.pages.filter((p) => !p.sections?.length);
  const navLinkExists = (p: SiteTemplatePageDef) => {
    const navText = label("nav." + p.navKey);
    return existingLinks.some((l) => l.url === p.url || (l.text || "").toLowerCase() === navText.toLowerCase());
  };
  const navLabels = (template: SiteTemplateDef) => template.pages.filter((p) => p.navKey).map((p) => label("nav." + p.navKey));
  const churchName = UserHelper.currentUserChurch?.church?.name;
  const hasSavedPalette = !!existingStyle?.id && !!existingStyle.palette;

  const handleCreate = async () => {
    if (!selected || !ready || isSubmitting) return;
    setIsSubmitting(true);
    setErrors([]);
    try {
      const churchId = UserHelper.currentUserChurch.church.id;
      let firstCreatedPageId: string | null = null;
      let navSort = existingLinks.reduce((max, l) => Math.max(max, l.sort || 0), 0) + 1;
      for (const page of selected.pages) {
        const pageDef = withCalendar(page, calendarId);
        const isCustom = !!pageDef.sections?.length;
        if (isCustom && !pageExists(pageDef)) {
          const title = pageTitle(pageDef);
          setStatus(label("creating").replace("{title}", title));
          const saved = await ApiHelper.post("/pages", [{ churchId, siteId, title, url: pageDef.url, layout: "headerFooter" }], "ContentApi");
          const pageId = saved[0].id;
          if (!firstCreatedPageId) firstCreatedPageId = pageId;
          let sort = 1;
          for (const sectionDef of getSectionDefs(pageDef.sections)) {
            await ApiHelper.post("/sections/tree", { section: buildTemplateSection(sectionDef, { pageId, zone: "main", sort: sort++ }) }, "ContentApi");
          }
        }
        if (pageDef.navKey) {
          const navText = label("nav." + pageDef.navKey);
          if (!navLinkExists(pageDef)) {
            await ApiHelper.post("/links", [{ churchId, siteId, category: "website", linkType: "url", linkData: "", icon: pageDef.navIcon || "", text: navText, url: pageDef.url, sort: navSort++ }], "ContentApi");
          }
        }
      }
      // Theme the site to the chosen template, but never overwrite a church's own palette.
      const designCss = selected.theme.customCss;
      const addDesign = designCss && customPages(selected).some(p => !pageExists(p)) && !existingStyle?.customCss?.includes(designCss);
      // With nothing saved the Api returns its default style (no id); that is not the church's own palette.
      const usePalette = !hasSavedPalette;
      if (existingStyle && (usePalette || addDesign)) {
        const gs: GlobalStyleInterface = { ...existingStyle, palette: usePalette ? JSON.stringify(selected.theme.palette) : existingStyle.palette };
        if (usePalette && (!existingStyle.id || !gs.fonts)) gs.fonts = JSON.stringify(selected.theme.fonts);
        if (addDesign) gs.customCss = [gs.customCss, designCss].filter(Boolean).join("\n");
        // Copy-on-write: if the loaded row isn't this site's, fork it so we never overwrite the primary.
        if ((existingStyle.siteId || "") !== siteId) { delete gs.id; gs.siteId = siteId; }
        await ApiHelper.post("/globalStyles", [gs], "ContentApi");
      }
      props.updatedCallback(firstCreatedPageId);
    } catch (err) {
      setReady(false);
      setErrors([(err instanceof Error ? err.message : "") || label("errFailed")]);
    } finally {
      setIsSubmitting(false);
      setStatus("");
    }
  };

  const cardSx = {
    border: "1px solid",
    borderColor: "divider",
    borderRadius: "var(--b1-radius-panel)",
    padding: "12px",
    cursor: "pointer",
    display: "flex",
    flexDirection: "column",
    textAlign: "left",
    color: "text.primary",
    width: "100%",
    backgroundColor: "background.paper",
    "&:focus-visible": { outline: "3px solid", outlineColor: "primary.main", outlineOffset: 2 },
    height: "100%",
    transition: "border-color 140ms, background-color 140ms",
    "&:hover": { borderColor: "primary.main", backgroundColor: "action.hover" }
  };

  const getListView = () => (
    <>
      <Typography variant="body2" color="text.secondary" sx={{ marginBottom: 2 }}>{label("intro")}</Typography>
      <Grid ref={galleryRef} container spacing={2}>
        {siteTemplates.map((template) => (
          <Grid size={{ xs: 12, sm: 6, md: 4 }} key={template.key}>
            <Box component="button" type="button" aria-label={label("names." + template.key)} sx={cardSx} onClick={() => {
              lastCard.current = template.key;
              setPageIndex(0);
              setCalendarId("");
              setSelected(template);
            }} data-testid={"site-template-" + template.key}>
              <SiteTemplatePreview page={template.pages[0]} navLabels={navLabels(template)} churchName={churchName} maxHeight={260} fonts={template.theme.fonts} palette={template.theme?.palette} />
              <Typography sx={{ fontSize: 16, fontWeight: 600, marginTop: "12px" }}>{label("names." + template.key)}</Typography>
              <Typography sx={{ fontSize: 14, color: "text.secondary" }}>{label("descriptions." + template.key)}</Typography>
              <Typography sx={{ fontSize: 12, color: "text.secondary", marginTop: "4px" }}>
                {label("pageCount").replace("{count}", customPages(template).length.toString())}
              </Typography>
            </Box>
          </Grid>
        ))}
      </Grid>
    </>
  );

  const getDetailView = () => {
    if (!selected) return null;
    const pages = customPages(selected);
    const navOnly = navOnlyPages(selected);
    const navToAdd = navOnly.filter((p) => !navLinkExists(p));
    const hasConflicts = pages.some(pageExists);
    return (
      <>

        {isSubmitting && status && (
          <Box sx={{ display: "flex", alignItems: "center", gap: 2, padding: 2, marginBottom: 2, backgroundColor: "var(--b1-selected)", color: "var(--b1-on-selected)", borderRadius: "var(--b1-radius-control)" }}>
            <CircularProgress size={22} />
            <Typography role="status">{status}</Typography>
          </Box>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ marginBottom: 2 }}>{label("descriptions." + selected.key)}</Typography>
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", mb: 2 }}>
          {pages.map((p, index) => (
            <Button key={p.url} aria-pressed={index === pageIndex} variant={index === pageIndex ? "contained" : "outlined"} onClick={() => setPageIndex(index)}>
              {pageTitle(p)}
              {pageExists(p) && <Typography component="span" sx={{ ml: 1, fontSize: 12 }}>{label("exists")}</Typography>}
            </Button>
          ))}
        </Box>
        <Box sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 1, mb: 2 }}>
          <Button aria-pressed={!phone} onClick={() => setPhone(false)} variant={!phone ? "outlined" : "text"}>{label("desktop")}</Button>
          <Button aria-pressed={phone} onClick={() => setPhone(true)} variant={phone ? "outlined" : "text"}>{label("phone")}</Button>
          <Typography variant="body2">{selected.theme.fonts.heading} / {selected.theme.fonts.body}</Typography>
          {collections.includes(selected) && calendars.length > 0 && pages.some(p => !pageExists(p) && withCalendar(p, "preview") !== p) && (
            <TextField select size="small" label={label("calendar")} sx={{ width: 240, maxWidth: "100%" }} disabled={isSubmitting} value={calendarId || "sample"}
              onChange={e => setCalendarId(e.target.value === "sample" ? "" : e.target.value)}>
              <MenuItem value="sample">{label("sample")}</MenuItem>
              {calendars.map(c => <MenuItem key={c.id} value={c.id}>{c.name}</MenuItem>)}
            </TextField>
          )}
        </Box>
        <Typography variant="body2" sx={{ mb: 1 }}>{label("sampleNote")} {hasSavedPalette && label("paletteNote")}</Typography>
        <Box sx={{ maxWidth: phone ? 390 : 800, mx: "auto" }}>
          <SiteTemplatePreview page={withCalendar(pages[pageIndex], calendarId)} phone={phone} navLabels={navLabels(selected)} churchName={churchName} maxHeight={Infinity} palette={selected.theme.palette} fonts={selected.theme.fonts} />
        </Box>
        {navToAdd.length > 0 && (
          <Typography variant="body2" color="text.secondary" sx={{ marginTop: 2 }}>
            {label("navLinksNote")} {navToAdd.map((p) => label("nav." + p.navKey)).join(", ")}
          </Typography>
        )}
        {hasConflicts && (
          <Typography variant="body2" color="text.secondary" sx={{ marginTop: 1 }}>{label("existsNote")}</Typography>
        )}
      </>
    );
  };

  return (
    <Dialog open={props.open} onClose={isSubmitting ? undefined : props.onClose} fullWidth maxWidth="lg">
      <DialogTitle tabIndex={-1} ref={titleRef}>{selected ? label("names." + selected.key) : label("title")}</DialogTitle>
      <DialogContent key={selected?.key} dividers><ErrorMessages errors={errors} />{selected ? getDetailView() : getListView()}</DialogContent>
      <DialogActions>
        {selected && <Button onClick={() => setSelected(null)} disabled={isSubmitting} data-testid="site-template-back-button">{label("back")}</Button>}
        <Button onClick={props.onClose} disabled={isSubmitting}>{Locale.label("common.cancel")}</Button>
        {selected && (
          <Button variant="contained" onClick={handleCreate} disabled={isSubmitting || !ready} data-testid="site-template-create-button">
            {label("create")}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
};
