import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, TextField, Box, Typography, Stack, Avatar, InputAdornment } from "@mui/material";
import { Search as SearchIcon, MusicNote as MusicIcon, Close as CloseIcon, Add as AddIcon, OpenInNew as OpenIcon } from "@mui/icons-material";
import React, { useEffect, memo, useCallback, useMemo } from "react";
import { ApiHelper, Locale, Loading } from "@churchapps/apphelper";
import { AppIconButton } from "../../components/ui/AppIconButton";
import { type SongDetailInterface, type SongDetailLinkInterface } from "../../helpers";
import { CreateSongDetail } from "./components/CreateSongDetail";
import { EmptyState, StatusBadge } from "../../components/ui";
import { CommonsApi, getWorshipCommonsOrigin, type CommonsSongDetail, type CommonsSongSummary } from "../../serverAdmin/commonsApi";
import { commonsLyrics, sortCommonsResults } from "./commonsChart";

// Published WorshipCommons songs (GET /commons/songs?q=). Any failure → no section.
const searchWorshipCommons = async (q: string): Promise<CommonsSongSummary[]> => {
  try {
    const data = await CommonsApi.get<CommonsSongSummary[] | { rows?: CommonsSongSummary[] } | null>(`/songs?q=${encodeURIComponent(q)}`);
    const rows: CommonsSongSummary[] = Array.isArray(data) ? data : Array.isArray(data?.rows) ? data.rows : [];
    return sortCommonsResults(rows.filter((r) => r && r.id && r.title), q);
  } catch {
    return [];
  }
};

const confidenceLabel = (c?: string) => (c ? Locale.label(`serverAdmin.commonsTab.confidence.${c}`, c) : "");
const licenseLabel = (l?: string) => (l === "WC" ? Locale.label("serverAdmin.commonsTab.licenseWc") : l === "PD" ? Locale.label("serverAdmin.commonsTab.licensePd") : l || "");

interface Props {
  searchText?: string;
  commonsId?: string;
  commonsKey?: string;
  onClose: () => void;
  // lyrics and keySignature fill the arrangement of a newly added WorshipCommons song
  onSelect: (songDetail: SongDetailInterface, arrangement?: { lyrics: string; keySignature?: string }) => void | Promise<void>;
}

export const SongSearchDialog: React.FC<Props> = memo((props) => {
  const [searchText, setSearchText] = React.useState<string>(props.searchText || "");
  const [songDetails, setSongDetails] = React.useState<SongDetailInterface[] | null>(null);
  const [commonsSongs, setCommonsSongs] = React.useState<CommonsSongSummary[]>([]);
  const [showCreate, setShowCreate] = React.useState(false);
  const [isSearching, setIsSearching] = React.useState(false);
  const [addError, setAddError] = React.useState(false);
  const adding = React.useRef(false);

  useEffect(() => {
    if (props.searchText) handleSearch();
  }, [props.searchText]);

  // A direct link previews one published song. Only the existing Select action writes to the church.
  const requestId = React.useRef(0);
  useEffect(() => {
    if (!props.commonsId) return;
    const id = props.commonsId;
    const seq = ++requestId.current;
    setIsSearching(true);
    setCommonsSongs([]);
    setSongDetails([]);
    CommonsApi.get<CommonsSongSummary>(`/songs/${encodeURIComponent(id)}`).then(song => {
      if (seq !== requestId.current || song?.id !== id || !song.title) return;
      const key = props.commonsKey || "";
      setCommonsSongs([/^[A-G][b#]?m?$/.test(key) ? { ...song, songKey: key } : song]);
    }).catch(() => {}).finally(() => { if (seq === requestId.current) setIsSearching(false); });
    return () => { requestId.current++; };
  }, [props.commonsId, props.commonsKey]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    setSearchText(e.target.value);
  }, []);

  const handleSearch = useCallback(async () => {
    if (!searchText.trim()) return;
    setIsSearching(true);
    requestId.current++;
    const commons = searchWorshipCommons(searchText.trim());
    try {
      const data = await ApiHelper.get("/praiseCharts/search?q=" + encodeURIComponent(searchText), "ContentApi");
      setSongDetails(data);
    } catch (error) {
      console.error("Search failed:", error);
      setSongDetails([]);
    } finally {
      setCommonsSongs(await commons);
      setIsSearching(false);
    }
  }, [searchText]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent<HTMLDivElement>) => {
      if (e.key === "Enter") {
        e.preventDefault();
        handleSearch();
      }
    },
    [handleSearch]
  );

  const handleImageError = useCallback((e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.style.display = "none";
  }, []);

  const handleSongClick = useCallback(
    async (songDetail: SongDetailInterface) => {
      if (!songDetail.id) {
        songDetail = await ApiHelper.post("/songDetails/create", songDetail, "ContentApi");
      }
      if (songDetail) props.onSelect(songDetail);
    },
    [props.onSelect]
  );

  // Mirror of the manual path (CreateSongDetail → POST /songDetails) plus a link back to the WorshipCommons song page.
  const handleCommonsClick = useCallback(
    async (song: CommonsSongSummary) => {
      if (adding.current) return;
      adding.current = true;
      setAddError(false);
      try {
        // Read the chart first, so a failed read adds nothing rather than a song without words.
        const full = await CommonsApi.get<CommonsSongDetail>(`/songs/${encodeURIComponent(song.id)}`);
        // The chart is written in the song's own key. The key picked on WorshipCommons becomes the arrangement key.
        const created: SongDetailInterface[] = await ApiHelper.post("/songDetails", [{ title: song.title, artist: song.writer || "", seconds: 0, keySignature: full.songKey || undefined }], "ContentApi");
        const sd = created?.[0];
        if (!sd?.id) throw new Error("Song was not saved");
        const link: SongDetailLinkInterface = { songDetailId: sd.id, service: "WorshipCommons", serviceKey: song.id, url: `${getWorshipCommonsOrigin()}/songs/${song.id}` };
        try { await ApiHelper.post("/songDetailLinks", [link], "ContentApi"); } catch (e) { console.error("WorshipCommons link failed:", e); }
        await props.onSelect(sd, { lyrics: commonsLyrics(full), keySignature: song.songKey || full.songKey || undefined });
      } catch (e) {
        console.error("Adding the WorshipCommons song failed:", e);
        setAddError(true);
      } finally {
        adding.current = false;
      }
    },
    [props.onSelect]
  );

  const commonsResults = useMemo(() => {
    if (isSearching || commonsSongs.length === 0) return null;
    return (
      <Box sx={{ mb: 3 }} data-testid="song-search-commons-section">
        <Typography variant="subtitle2" color="text.secondary" sx={{ mb: 1 }}>{Locale.label("songs.search.worshipCommonsFree")}</Typography>
        {addError && <Alert severity="error" sx={{ mb: 1.5 }}>{Locale.label("songs.search.addFailed")}</Alert>}
        <Stack spacing={1.5}>
          {commonsSongs.map((song) => (
            <Box key={song.id} sx={{ cursor: "pointer", border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-control)", p: 1.5, "&:hover": { bgcolor: "action.hover" } }} onClick={() => handleCommonsClick(song)} data-testid={`song-search-commons-${song.id}`}>
              <Stack direction="row" spacing={2} alignItems="center">
                <Avatar variant="rounded" sx={{ width: 40, height: 40, bgcolor: "var(--b1-selected)", color: "var(--b1-on-selected)" }}><MusicIcon /></Avatar>
                <Box sx={{ flex: 1, minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600 }}>{song.title}</Typography>
                  {song.writer && <Typography variant="body2" color="text.secondary">{song.writer}</Typography>}
                  <Stack direction="row" spacing={0.5} sx={{ mt: 0.5 }} flexWrap="wrap" useFlexGap>
                    {song.songKey && <StatusBadge tone="neutral">{song.songKey}</StatusBadge>}
                    {song.confidence && <StatusBadge tone={song.sundayReady ? "success" : "neutral"}>{confidenceLabel(song.confidence)}</StatusBadge>}
                    {song.license && <StatusBadge tone="neutral">{licenseLabel(song.license)}</StatusBadge>}
                  </Stack>
                </Box>
                <Button
                  size="small"
                  component="a"
                  href={`${getWorshipCommonsOrigin()}/songs/${song.id}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  endIcon={<OpenIcon />}
                  onClick={(e: React.MouseEvent) => e.stopPropagation()}
                  sx={{ whiteSpace: "nowrap" }}
                >
                  {Locale.label("songs.search.viewOnWorshipCommons")}
                </Button>
                <AppIconButton label={Locale.label("songs.search.selectAria").replace("{title}", song.title)} icon={<AddIcon />} tone="card" intent="add" />
              </Stack>
            </Box>
          ))}
        </Stack>
      </Box>
    );
  }, [commonsSongs, isSearching, handleCommonsClick, addError]);

  const searchResults = useMemo(() => {
    if (isSearching) {
      return (
        <Box sx={{ display: "flex", justifyContent: "center", py: 4 }}>
          <Loading size="sm" />
        </Box>
      );
    }

    if (songDetails === null) {
      return <EmptyState variant="plain" icon={<SearchIcon />} title={Locale.label("songs.search.enterQuery") || "Enter a search term to find songs."} />;
    }

    if (songDetails.length === 0) {
      if (commonsSongs.length > 0) return null;
      return (
        <EmptyState
          variant="plain"
          icon={<MusicIcon />}
          title={Locale.label("songs.search.noResults") || "No songs found for your search."}
          action={(
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => setShowCreate(true)}>
              {Locale.label("songs.search.createManually") || "Create Manually"}
            </Button>
          )}
        />
      );
    }

    return (
      <Stack spacing={2}>
        {songDetails.map((songDetail, index) => (
          <Box key={index} sx={{ cursor: "pointer", border: 1, borderColor: "divider", borderRadius: "var(--b1-radius-control)", p: 1.5, "&:hover": { bgcolor: "action.hover" } }} onClick={() => handleSongClick(songDetail)}>
            <Stack direction="row" spacing={2} alignItems="center">
              <Avatar
                variant="rounded"
                src={songDetail.thumbnail}
                sx={{ width: 40, height: 40, bgcolor: "var(--b1-selected)", color: "var(--b1-on-selected)" }}
                onError={handleImageError}>
                <MusicIcon />
              </Avatar>

              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{songDetail.title}</Typography>
                {songDetail.artist && (
                  <Typography variant="body2" color="text.secondary">{songDetail.artist}</Typography>
                )}
              </Box>

              <AppIconButton label={Locale.label("songs.search.selectAria").replace("{title}", songDetail.title || "")} icon={<AddIcon />} tone="card" intent="add" />
            </Stack>
          </Box>
        ))}
      </Stack>
    );
  }, [songDetails, isSearching, handleImageError, handleSongClick, commonsSongs.length]);

  return (
    <Dialog open={true} onClose={props.onClose} fullWidth maxWidth="md">
      <DialogTitle>
        <Stack direction="row" justifyContent="space-between" alignItems="center">
          <Stack direction="row" spacing={2} alignItems="center">
            <SearchIcon sx={{ color: "primary.main" }} />
            <Typography variant="h6" component="span">{Locale.label("songs.search.title") || "Search for a Song"}</Typography>
          </Stack>
          <AppIconButton label={Locale.label("common.close")} icon={<CloseIcon />} onClick={props.onClose} />
        </Stack>
      </DialogTitle>

      <DialogContent sx={{ pb: 2 }}>
        <Box sx={{ mb: 3 }}>
          <TextField
            fullWidth
            label={Locale.label("songs.search.inputLabel") || "Title or Artist"}
            placeholder={Locale.label("songs.search.inputPlaceholder") || "Enter song title or artist name..."}
            value={searchText}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            data-testid="song-search-dialog-input"
            aria-label={Locale.label("songs.songSearchDialog.songTitleOrArtistAria")}
            InputProps={{
              startAdornment: (
                <InputAdornment position="start">
                  <SearchIcon color="action" />
                </InputAdornment>
              ),
              endAdornment: (
                <InputAdornment position="end">
                  <AppIconButton label={Locale.label("common.search")} icon={<SearchIcon />} onClick={handleSearch} disabled={!searchText.trim() || isSearching} data-testid="song-search-dialog-button" />
                </InputAdornment>
              )
            }}
            sx={{ mb: 2 }}
          />
        </Box>

        <Box sx={{ maxHeight: 400, overflowY: "auto" }}>
          {!showCreate ? (
            <Box>
              {commonsResults}
              {searchResults}

              {songDetails && (songDetails.length > 0 || commonsSongs.length > 0) && (
                <Box
                  sx={{
                    mt: 3,
                    pt: 2,
                    borderTop: "1px solid",
                    borderColor: "divider"
                  }}>
                  <Button variant="text" startIcon={<AddIcon />} onClick={() => setShowCreate(true)} sx={{ color: "text.secondary" }}>
                    {Locale.label("songs.search.createManually") || "Create Manually"}
                  </Button>
                </Box>
              )}
            </Box>
          ) : (
            <CreateSongDetail
              onSave={(sd: SongDetailInterface) => {
                props.onSelect(sd);
              }}
            />
          )}
        </Box>
      </DialogContent>

      <DialogActions sx={{ px: 3, pb: 3 }}>
        <Stack direction="row" justifyContent="space-between" alignItems="center" sx={{ width: "100%" }}>
          <Typography variant="caption" color="text.secondary">
            {Locale.label("songs.songSearchDialog.poweredBy")}{" "}
            <a href="https://www.praisecharts.com/?XID=churchapps" target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>
              PraiseCharts
            </a>
          </Typography>
          <Button variant="outlined" onClick={props.onClose} data-testid="song-search-dialog-close" aria-label={Locale.label("songs.songSearchDialog.closeDialogAria")}>
            {Locale.label("common.close") || "Close"}
          </Button>
        </Stack>
      </DialogActions>
    </Dialog>
  );
});
