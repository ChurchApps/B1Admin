import React from "react";
import {
  Box,
  Stack,
  Typography,
  List,
  ListItem,
  ListItemIcon,
  ListItemText,
  Divider,
  Icon
} from "@mui/material";
import {
  Edit as EditIcon,
  ArrowUpward as ArrowUpIcon,
  ArrowDownward as ArrowDownIcon,
  Tab as TabIcon,
  SubdirectoryArrowRight as ChildIcon
} from "@mui/icons-material";
import { Locale } from "@churchapps/apphelper";
import type { LinkInterface } from "@churchapps/helpers";
import { CardWithHeader, EmptyState, StatusBadge } from "../../components/ui";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { useReorderableLinks } from "../../hooks";
import { type AppTabInterface } from "../types";

interface Props {
  onSelected?: (tab: LinkInterface) => void;
  refreshKey?: number;
}

const typeLabel = (linkType: string) => {
  switch (linkType) {
    case "bible": return Locale.label("settings.appEdit.bible");
    case "stream": return Locale.label("settings.appEdit.liveStream");
    case "votd": return Locale.label("settings.appEdit.verseOfDay");
    case "sermons": return Locale.label("settings.appEdit.sermons");
    case "checkin": return Locale.label("settings.appEdit.checkin");
    case "donation": return Locale.label("settings.appEdit.donation");
    case "directory": return Locale.label("settings.appEdit.memberDirectory");
    case "groups": return Locale.label("settings.appEdit.myGroups");
    case "volunteer": return Locale.label("settings.appEdit.volunteerOpportunities");
    case "plans": return Locale.label("settings.appEdit.plans");
    case "songs": return Locale.label("settings.appEdit.songs");
    case "registrations": return Locale.label("settings.appEdit.registrations");
    case "requests": return Locale.label("settings.appEdit.requests");
    case "page": return Locale.label("settings.appEdit.internalPage");
    default: return linkType;
  }
};

export function AppTabs({ onSelected = () => {}, refreshKey = 0 }: Props) {
  const { links: tabs, moveUp, moveDown } = useReorderableLinks("b1Tab", { refresh: refreshKey });

  // Folders hold one level of tabs. A tab whose folder is gone is listed at the top level.
  const topLevel = tabs.filter(t => !t.parentId || !tabs.some(p => p.id === t.parentId && p.linkType === "folder"));
  const childrenOf = (folder: LinkInterface) => (folder.linkType === "folder" ? tabs.filter(t => t.parentId === folder.id) : []);
  const rows = topLevel.flatMap((tab, index) => [
    { tab, index, siblings: topLevel, nested: false },
    ...childrenOf(tab).map((child, childIndex, children) => ({ tab: child, index: childIndex, siblings: children, nested: true }))
  ]);

  const getTypeLabel = (tab: LinkInterface) => {
    if (tab.linkType === "url") return tab.url;
    if (tab.linkType !== "folder") return typeLabel(tab.linkType);
    const count = childrenOf(tab).length;
    return count === 1 ? Locale.label("settings.appTabs.folderOneTab") : Locale.label("settings.appTabs.folderTabs").replace("{}", String(count));
  };

  const handleEdit = (tab: LinkInterface) => {
    onSelected(tab);
  };

  const getVisibilityLabel = (visibility?: string) => {
    switch (visibility) {
      case "visitors": return Locale.label("settings.appEdit.loggedInUsers");
      case "members": return Locale.label("settings.appEdit.membersStaff");
      case "staff": return Locale.label("settings.appEdit.staffOnly");
      case "team": return Locale.label("settings.appEdit.team");
      case "groups": return Locale.label("settings.appEdit.groups");
      default: return Locale.label("settings.appEdit.everyone");
    }
  };

  const renderTabItem = ({ tab, index, siblings, nested }: typeof rows[number], rowIndex: number) => (
    <React.Fragment key={tab.id || rowIndex}>
      <ListItem sx={{ py: 2, px: { xs: 0, md: 2 }, pl: nested ? { xs: 2, md: 6 } : undefined, flexWrap: "wrap" }} data-nested={nested ? "true" : "false"}>
        {nested && <ChildIcon sx={{ fontSize: 18, color: "text.secondary", mr: 1 }} />}
        <ListItemIcon sx={{ minWidth: 0, mr: 2 }}>
          {(tab as AppTabInterface)?.photo ? (
            <Box
              sx={{
                borderRadius: "var(--b1-radius-control)",
                overflow: "hidden",
                width: { xs: 40, sm: 71 },
                height: 40,
                display: "flex",
                alignItems: "center",
                justifyContent: "center"
              }}
            >
              <img
                src={(tab as AppTabInterface).photo}
                alt={tab.text || Locale.label("settings.appEdit.tabIconAlt")}
                style={{ width: "100%", height: "100%", objectFit: "cover" }}
              />
            </Box>
          ) : (
            <Box
              sx={{
                backgroundColor: "action.hover",
                borderRadius: "var(--b1-radius-control)",
                width: { xs: 40, sm: 71 },
                height: 40,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "text.secondary"
              }}
            >
              <Icon sx={{ fontSize: 20 }}>{tab.icon}</Icon>
            </Box>
          )}
        </ListItemIcon>
        <ListItemText sx={{ flex: "1 1 170px", overflowWrap: "anywhere" }}
          primary={
            <Stack direction={{ xs: "column", md: "row" }} spacing={1} alignItems={{ xs: "flex-start", md: "center" }} useFlexGap flexWrap="wrap" sx={{ "& > span": { whiteSpace: "normal" } }}>
              <Typography variant="body1" component="h3" sx={{ fontWeight: 600 }}>
                {tab.text || Locale.label("settings.appTabs.untitled")}
              </Typography>
              <StatusBadge>{getVisibilityLabel((tab as AppTabInterface).visibility)}</StatusBadge>
            </Stack>
          }
          secondary={
            <Typography variant="body2" color="text.secondary">
              {getTypeLabel(tab)}
            </Typography>
          }
          slotProps={{
            primary: { component: "div" },
            secondary: { component: "div" }
          }}
        />
        <Box sx={{ ml: "auto", display: "flex", justifyContent: "flex-end", flexBasis: { xs: "100%", sm: "auto" } }}>
          <Stack direction="row" spacing={0.5}>
            <AppIconButton label={Locale.label("settings.appTabs.moveUp")} icon={<ArrowUpIcon />} onClick={() => moveUp(index, siblings)} disabled={index === 0} />
            <AppIconButton label={Locale.label("settings.appTabs.moveDown")} icon={<ArrowDownIcon />} onClick={() => moveDown(index, siblings)} disabled={index === siblings.length - 1} />
            <AppIconButton label={Locale.label("common.edit")} icon={<EditIcon />} tone="card" onClick={() => handleEdit(tab)} />
          </Stack>
        </Box>
      </ListItem>
      {rowIndex < rows.length - 1 && <Divider component="li" aria-hidden="true" />}
    </React.Fragment>
  );

  return (
    <CardWithHeader
      title={Locale.label("settings.appTabs.title")}
      icon={<TabIcon />}
    >
      {tabs.length === 0
        ? (
          <EmptyState
            icon={<TabIcon />}
            title={Locale.label("settings.appTabs.noTabs")}
            description={Locale.label("settings.appTabs.noTabsDesc")}
            variant="card"
          />
        )
        : (
          <List sx={{ p: 0 }}>
            {rows.map((row, rowIndex) => renderTabItem(row, rowIndex))}
          </List>
        )}
    </CardWithHeader>
  );
}
