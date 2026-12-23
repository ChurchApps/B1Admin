import React from "react";
import { createPortal } from "react-dom";
import { Link as RouterLink, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Icon } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import { QuickSetupModal, type WizardType } from "../../dashboard/components/QuickSetupModal";
import { useQuickActions } from "./useQuickActions";
import "./CommandPalette.css";

// The palette is always mounted (it's in the header); Add Person and its customization inputs load on first use.
const CreatePerson = React.lazy(() => import("../CreatePerson").then((m) => ({ default: m.CreatePerson })));

interface PaletteItem { n: string; a?: string[]; t: "nav" | "do" | "person" | "group" | "plan" | "fund" | "jump"; u: string; i?: string; k?: PaletteItem[]; p?: string }
export interface PaletteMenuItem { url: string; icon?: string; label: string; children?: PaletteMenuItem[] }

const getGroups = (): Record<PaletteItem["t"], string> => ({
  nav: Locale.label("components.commandPalette.groupNav"),
  do: Locale.label("components.commandPalette.groupDo"),
  person: Locale.label("components.commandPalette.groupPerson"),
  group: Locale.label("components.commandPalette.groupGroup"),
  plan: Locale.label("components.commandPalette.groupPlan"),
  fund: Locale.label("components.commandPalette.groupFund"),
  jump: Locale.label("components.commandPalette.groupJump")
});
const ORDER: PaletteItem["t"][] = ["nav", "do", "person", "group", "plan", "fund", "jump"];
const MAX = 12;

// Hyphens never matter ("b1 checkin" finds "B1 check-in"). When the whole phrase finds nothing, match word by word ("logo church").
const fold = (s: string) => s.toLowerCase().replace(/-/g, "");
const hay = (item: PaletteItem) => fold(item.n + " " + (item.a || []).join(" "));
export const matches = (item: PaletteItem, q: string) => hay(item).includes(fold(q));
const matchesWords = (item: PaletteItem, q: string) => fold(q).split(/\s+/).filter(Boolean).every((w) => hay(item).includes(w));

export const filterItems = (items: PaletteItem[], query: string) => {
  const q = query.trim().toLowerCase();
  const phrase = q ? items.filter((i) => matches(i, q)) : items.filter((i) => i.t === "nav");
  const hits = q && !phrase.length ? items.filter((i) => matchesWords(i, q)) : phrase;
  const sorted = ORDER.flatMap((t) => hits.filter((i) => i.t === t));
  return q ? sorted.slice(0, MAX) : sorted;
};

const isTypingTarget = (el: EventTarget | null) => el instanceof HTMLElement && (["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName) || el.isContentEditable);

const isMac = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform);

export const CommandPalette: React.FC<{ menu: PaletteMenuItem[]; label: string; page?: string }> = ({ menu, label, page }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [expanded, setExpanded] = React.useState<string[]>([]);
  const [active, setActive] = React.useState(0);
  const [addPerson, setAddPerson] = React.useState(false);
  const [wizard, setWizard] = React.useState<WizardType | null>(null);
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  const inputRef = React.useRef<HTMLInputElement>(null);
  const resultsRef = React.useRef<HTMLDivElement>(null);
  // Mouse hover also moves `active`. Scrolling on that yanks the row out from under a click.
  const fromKeyboard = React.useRef(false);

  const catalog = useQuery<{ items: PaletteItem[] }>({ queryKey: ["/palette", "MembershipApi"], enabled: open, staleTime: 30_000 });
  const quickActions = useQuickActions(open);

  // ponytail: SiteHeader (apphelper) has no slot yet, so portal into its toolbar (CSS order puts it first) and hide its primary dropdown in CSS. Replace with a prop once apphelper exposes one.
  React.useEffect(() => { setSlot(document.getElementById("site-toolbar")); }, [location.pathname]);

  const items = React.useMemo(() => {
    const server = catalog.data?.items || [];
    const nav = menu.map((m): PaletteItem => {
      const dup = server.find((s) => s.u === m.url);
      const k = m.children && m.children.length > 1 ? m.children.map((c): PaletteItem => ({ n: c.label, t: "jump", u: c.url, i: c.icon })) : undefined;
      return { n: m.label, a: dup ? [dup.n, ...(dup.a || [])] : undefined, t: "nav", u: m.url, i: m.icon, k };
    });
    if (quickActions.length) {
      const k = quickActions.map((q): PaletteItem => ({ n: q.label, t: "do", u: q.url, i: q.icon }));
      nav.push({ n: Locale.label("components.commandPalette.quickActions"), a: ["create", "add", "new", "set up", "get started"], t: "nav", u: "#quick", i: "bolt", k });
    }
    const all = [...nav, ...server.filter((s) => !menu.some((m) => m.url === s.u))].map((i): PaletteItem => ({ ...i, a: i.a && [...i.a] }));
    // Sub-pages and quick actions are searchable too: a row with the same url takes the label as an alias, otherwise the child gets its own row.
    all.filter((p) => p.t === "nav" && p.k).forEach((p) => p.k!.forEach((c) => {
      const same = all.find((i) => i.u === c.u);
      if (!same) all.push({ n: c.n, t: p.u === "#quick" ? "do" : "jump", u: c.u, i: c.i });
      else if (same.n !== c.n) same.a = [...(same.a || []), c.n];
    }));
    return all;
  }, [catalog.data, menu, quickActions]);

  const current = React.useMemo(() => {
    const path = location.pathname;
    const hit = (u: string) => (u === "/" ? path === "/" : path === u || path.startsWith(u + "/"));
    let best = 0, len = -1;
    items.forEach((it, idx) => {
      if (it.t !== "nav" || it.u.startsWith("#")) return;
      // >= so a later section beats Dashboard when both list the same page (My Work).
      [it.u, ...(it.k || []).map((c) => c.u)].forEach((u) => { if (hit(u) && u.length >= len) { best = idx; len = u.length; } });
    });
    return best;
  }, [items, location.pathname]);

  const close = React.useCallback(() => { setOpen(false); setQuery(""); setActive(0); setExpanded([]); }, []);
  const openPalette = React.useCallback(() => {
    // Open the full menu with the current section expanded and the current page highlighted; sections come first in items.
    const here = items[current]?.k ? items[current] : null;
    const child = here ? here.k!.findIndex((c) => c.u === location.pathname) : -1;
    setOpen(true);
    setQuery("");
    setExpanded(here ? [here.u] : []);
    setActive(child >= 0 ? current + 1 + child : current);
  }, [current, items, location.pathname]);
  // A jump changes the URL right away but the router commits the new location only once the lazy page has loaded.
  // Opened in between, the menu expanded the previous section; follow the route once it lands (unless the user is searching).
  const openedAtPath = React.useRef(location.pathname);
  React.useEffect(() => {
    if (!open) { openedAtPath.current = location.pathname; return; }
    if (openedAtPath.current === location.pathname) return;
    openedAtPath.current = location.pathname;
    if (!query) openPalette();
  }, [open, location.pathname, query, openPalette]);
  // One section open at a time; with the others collapsed the section's row index equals its index in items.
  const toggle = (u: string) => {
    fromKeyboard.current = true;
    setExpanded((e) => (e.includes(u) ? [] : [u]));
    setActive(items.findIndex((i) => i.t === "nav" && i.u === u));
  };

  // On touch screens a programmatic focus raises the soft keyboard over the menu, so only autofocus with a fine pointer or a keyboard shortcut.
  const openedByKey = React.useRef(false);
  React.useEffect(() => {
    if (!open) return;
    const touch = window.matchMedia?.("(pointer: coarse)").matches;
    if (!touch || openedByKey.current) inputRef.current?.focus();
    openedByKey.current = false;
  }, [open]);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const slash = e.key === "/" && !open && !e.metaKey && !e.ctrlKey && !e.altKey && !isTypingTarget(e.target);
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) close(); else { openedByKey.current = true; openPalette(); }
      } else if (slash) {
        e.preventDefault();
        openedByKey.current = true;
        openPalette();
      } else if (e.key === "Escape" && open) {
        e.preventDefault();
        close();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, close, openPalette]);

  const shown = React.useMemo(() => {
    if (query.trim()) return filterItems(items, query);
    const rows: PaletteItem[] = [];
    items.filter((i) => i.t === "nav").forEach((n) => {
      rows.push(n);
      if (n.k && expanded.includes(n.u)) n.k.forEach((c) => rows.push({ ...c, p: n.u }));
    });
    return rows;
  }, [items, query, expanded]);

  const scrollActiveIntoView = React.useCallback(() => {
    resultsRef.current?.querySelector(".om-hit.active")?.scrollIntoView({ block: "nearest" });
  }, []);
  // Once on open, so the current section is on screen. Not on every result refresh — that
  // scrolled the list while a click was in flight and the row detached.
  React.useEffect(() => { if (open) scrollActiveIntoView(); }, [open, scrollActiveIntoView]);
  React.useEffect(() => {
    if (!fromKeyboard.current) return;
    fromKeyboard.current = false;
    scrollActiveIntoView();
  }, [active, scrollActiveIntoView]);

  const run = React.useCallback((item: PaletteItem) => {
    if (item.k && !query) { toggle(item.u); return; }
    if (item.k && item.u.startsWith("#")) {
      // Searching "quick" lands on a section with no page of its own: show it expanded in the menu instead.
      setQuery("");
      setExpanded([item.u]);
      setActive(items.indexOf(item));
      return;
    }
    close();
    if (item.u === "#addPerson") setAddPerson(true);
    else if (item.u.startsWith("#wizard:")) setWizard(item.u.slice(8) as WizardType);
    else if (/^https?:/.test(item.u)) window.open(item.u, "_blank", "noopener");
    else navigate(item.u);
  }, [close, navigate, query, items]);

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      fromKeyboard.current = true;
      setActive((i) => Math.min(shown.length - 1, i + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      fromKeyboard.current = true;
      setActive((i) => Math.max(0, i - 1));
    } else if (e.key === "Enter" && shown[active]) {
      e.preventDefault();
      run(shown[active]);
    } else if (!query && e.key === "ArrowRight" && shown[active]?.k && !expanded.includes(shown[active].u)) {
      e.preventDefault();
      toggle(shown[active].u);
    } else if (!query && e.key === "ArrowLeft" && shown[active]) {
      const row = shown[active];
      const parent = row.p || (row.k && expanded.includes(row.u) ? row.u : null);
      if (parent) {
        e.preventDefault();
        toggle(parent);
      }
    }
  };

  const field = slot && createPortal(
    <div className="om-nav">
      <RouterLink to="/" className="om-logo" aria-label={Locale.label("components.wrapper.dash")}><img src="/images/logo-icon.png" alt="" /></RouterLink>
      <button type="button" className="om-search" onClick={openPalette} data-testid="command-palette-open" title={Locale.label("components.commandPalette.searchOrJump") + " (" + (isMac ? "⌘" : "Ctrl") + " K)"}>
        <span className="sr-only">{Locale.label("components.commandPalette.searchOrJump")} </span><Icon fontSize="small">search</Icon>
        <span className="om-search-label">
          <span data-testid="command-palette-section">{label}</span>
          {page && page !== label && <><span className="om-search-sep">›</span><span className="om-search-page" data-testid="command-palette-page">{page}</span></>}
        </span>
        <kbd>{isMac ? "⌘" : "Ctrl"} K</kbd>
      </button>
    </div>,
    slot
  );

  const palette = open && createPortal(
    <div className="om-overlay" role="dialog" aria-modal="true" aria-label={Locale.label("components.commandPalette.title")} data-testid="command-palette" onMouseDown={(e) => { if (e.target === e.currentTarget) close(); }}>
      <div className="om-palette">
        <input ref={inputRef} value={query} onChange={(e) => { setQuery(e.target.value); setActive(0); }} onKeyDown={onInputKey} placeholder={Locale.label("components.commandPalette.placeholder")} autoComplete="off" aria-label={Locale.label("components.commandPalette.searchOrJump")} />
        <div className="om-palette-results" ref={resultsRef}>
          {shown.length === 0 && <div className="om-group-label">{catalog.isLoading ? Locale.label("common.loading") : Locale.label("components.commandPalette.noResults")}</div>}
          {shown.map((item, idx) => (
            <React.Fragment key={(item.p || "") + item.t + item.u}>
              {query && item.t !== shown[idx - 1]?.t && <div className="om-group-label">{getGroups()[item.t]}</div>}
              <button
                type="button"
                className={"om-hit" + (item.p ? " om-child" : "") + (idx === active ? " active" : "")}
                aria-expanded={item.k && !query ? expanded.includes(item.u) : undefined}
                aria-current={item.p && item.u === location.pathname ? "page" : undefined}
                onMouseMove={() => { if (idx !== active) setActive(idx); }}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => run(item)}
              >
                <span>{item.i && <Icon fontSize="small">{item.i}</Icon>}<span>{item.n}</span></span>
                <small>{item.k && !query ? <Icon fontSize="small">{expanded.includes(item.u) ? "expand_less" : "expand_more"}</Icon> : item.t === "do" || item.t === "nav" || item.p ? "" : item.u}</small>
              </button>
            </React.Fragment>
          ))}
        </div>
      </div>
    </div>,
    document.body
  );

  return (
    <>
      {field}
      {palette}
      {addPerson && (
        <React.Suspense fallback={null}>
          <CreatePerson showInModal onClose={() => setAddPerson(false)} onCreate={(person) => { setAddPerson(false); navigate(person?.id ? "/people/" + person.id : "/people"); }} />
        </React.Suspense>
      )}
      {wizard && <QuickSetupModal wizardType={wizard} open onClose={() => setWizard(null)} onComplete={(url) => { setWizard(null); navigate(url); }} />}
    </>
  );
};
