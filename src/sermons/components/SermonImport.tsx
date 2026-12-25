import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiHelper, DateHelper, ErrorMessages, Locale, UserHelper } from "@churchapps/apphelper";
import type { PlaylistInterface, SermonInterface } from "@churchapps/helpers";
import { Box, Checkbox, FormControl, InputLabel, MenuItem, Select, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { FormCard } from "../../components/ui";
import { ScrollableTable } from "../../components/ui/ScrollableTable";

export type ImportSource = "youtube" | "vimeo" | "podcast";

interface Props {
  source: ImportSource;
  onDone: () => void;
}

interface Episode {
  guid: string;
  title: string;
  pubDate: string;
  description: string;
  audioUrl: string;
  duration: number;
  image: string;
}

interface ImportItem {
  key: string;
  sermon: SermonInterface;
  imported?: boolean;
}

interface ImportBatch {
  title?: string;
  image?: string;
  items: ImportItem[];
}

async function loadVideos(source: "youtube" | "vimeo", channel: string): Promise<ImportBatch> {
  const videos: SermonInterface[] = await ApiHelper.get(`/sermons/${source}Import/${encodeURIComponent(channel)}`, "ContentApi");
  const items = Array.isArray(videos) ? videos.map(sermon => ({ key: sermon.videoData || "", sermon })) : [];
  return { items };
}

async function loadPodcast(url: string): Promise<ImportBatch> {
  const [feed, existing]: [{ title: string; image: string; episodes?: Episode[]; error?: string }, SermonInterface[]] = await Promise.all([
    ApiHelper.getAnonymous("/podcast/feed?url=" + encodeURIComponent(url), "ContentApi"),
    ApiHelper.get("/sermons", "ContentApi")
  ]);
  if (feed?.error || !Array.isArray(feed?.episodes)) throw new Error("Invalid podcast feed");
  const urls = new Set((existing || []).map(s => s.audioUrl?.trim()).filter(Boolean));
  const items = feed.episodes.filter(episode => episode.audioUrl).map(episode => ({
    key: episode.guid,
    imported: urls.has(episode.audioUrl.trim()),
    sermon: {
      churchId: UserHelper.currentUserChurch.church.id,
      title: episode.title,
      description: episode.description,
      publishDate: new Date(episode.pubDate),
      duration: episode.duration || 0,
      thumbnail: episode.image || "",
      audioUrl: episode.audioUrl,
      videoType: "",
      videoData: "",
      videoUrl: "",
      permanentUrl: false
    }
  }));
  return { title: feed.title, image: feed.image, items };
}

export function SermonImport({ source, onDone }: Props) {
  const podcast = source === "podcast";
  const [input, setInput] = useState("");
  const [playlistId, setPlaylistId] = useState("");
  const [batch, setBatch] = useState<ImportBatch | null>(null);
  const [selected, setSelected] = useState(new Map<string, SermonInterface>());
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const { data: playlists = [] } = useQuery<PlaylistInterface[]>({ queryKey: ["/playlists", "ContentApi"], enabled: !!batch });

  const handleFetch = async () => {
    setBusy(true);
    setError("");
    try {
      const value = input.trim();
      const data = podcast ? await loadPodcast(value) : await loadVideos(source, value);
      if (!data.items.length) {
        setError(Locale.label(podcast ? "sermons.bulkImport.noEpisodes" : "sermons.bulkImport.noVideos"));
        return;
      }
      if (podcast) setSelected(new Map(data.items.filter(item => !item.imported).map(item => [item.key, item.sermon])));
      setBatch(data);
    } catch {
      setError(Locale.label(podcast ? "sermons.bulkImport.podcastFetchError" : "sermons.bulkImport.fetchError"));
    } finally {
      setBusy(false);
    }
  };

  const toggle = (item: ImportItem, checked: boolean) => {
    setSelected(previous => {
      const next = new Map(previous);
      if (checked) next.set(item.key, item.sermon);
      else next.delete(item.key);
      return next;
    });
  };

  const handleSave = async () => {
    if (!batch) return;
    if (!playlistId) return setError(Locale.label("sermons.bulkImport.selectPlaylist"));
    if (!selected.size) return setError(Locale.label(podcast ? "sermons.bulkImport.selectEpisodes" : "sermons.bulkImport.selectVideos"));
    const sermons = podcast ? batch.items.filter(item => !item.imported && selected.has(item.key)).map(item => item.sermon) : [...selected.values()];
    setBusy(true);
    setError("");
    try {
      await ApiHelper.post("/sermons", sermons.map(sermon => ({ ...sermon, playlistId })), "ContentApi");
      onDone();
    } catch {
      setError(Locale.label("common.saveError"));
    } finally {
      setBusy(false);
    }
  };

  const title = Locale.label("sermons.bulkImport.import");
  const playlistLabel = Locale.label("sermons.bulkImport.importIntoPlaylist");
  const fetchText = Locale.label(busy ? "sermons.bulkImport.fetching" : "sermons.bulkImport.fetch");
  return (
    <>
      <ErrorMessages errors={error ? [error] : []} />
      <FormCard icon={podcast ? "podcasts" : "video_library"} title={title} saveText={batch ? title : fetchText} onSave={batch ? handleSave : handleFetch} onCancel={onDone} isSubmitting={busy}>
        {!batch ? (
          <TextField
            fullWidth
            label={Locale.label(podcast ? "sermons.bulkImport.podcastFeedUrl" : `sermons.bulkImport.${source}ChannelId`)}
            placeholder={Locale.label(podcast ? "sermons.bulkImport.podcastFeedPlaceholder" : `sermons.bulkImport.${source}ChannelPlaceholder`)}
            name={podcast ? "feedUrl" : "channelId"}
            data-testid={podcast ? "podcast-feed-url-input" : undefined}
            value={input}
            onChange={event => setInput(event.target.value)}
          />
        ) : (
          <>
            {podcast && (
              <Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
                {batch.image && <Box component="img" src={batch.image} alt="" sx={{ width: 48, height: 48, borderRadius: 1, objectFit: "cover" }} />}
                <Typography variant="h6" component="h3">{batch.title}</Typography>
              </Box>
            )}
            <FormControl fullWidth>
              <InputLabel id="import-playlist-label">{playlistLabel}</InputLabel>
              <Select labelId="import-playlist-label" label={playlistLabel} name="playlistId" value={playlistId} onChange={event => setPlaylistId(event.target.value)}>
                {playlists.map(playlist => <MenuItem key={playlist.id} value={playlist.id}>{playlist.title}</MenuItem>)}
              </Select>
            </FormControl>
            <ScrollableTable label={Locale.label("sermons.bulkImport.title")} size="small">
              <TableHead>
                <TableRow>
                  <TableCell>{title}</TableCell>
                  <TableCell>{Locale.label("sermons.sermonEdit.title")}</TableCell>
                  {podcast && <TableCell>{Locale.label("sermons.publishDate")}</TableCell>}
                </TableRow>
              </TableHead>
              <TableBody>
                {batch.items.map(item => (
                  <TableRow key={item.key}>
                    <TableCell>
                      <Checkbox onChange={event => toggle(item, event.target.checked)} checked={!item.imported && selected.has(item.key)} disabled={item.imported} />
                    </TableCell>
                    <TableCell>
                      {item.sermon.title}
                      {item.imported && <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>{Locale.label("sermons.bulkImport.alreadyImported")}</Typography>}
                    </TableCell>
                    {podcast && <TableCell>{item.sermon.publishDate && DateHelper.prettyDate(item.sermon.publishDate)}</TableCell>}
                  </TableRow>
                ))}
              </TableBody>
            </ScrollableTable>
          </>
        )}
      </FormCard>
    </>
  );
}
