import React, { useEffect, memo, useCallback, useMemo } from "react";
import { type ArrangementInterface, type ArrangementKeyInterface, type SongDetailInterface } from "../../../helpers";
import { type LinkInterface } from "@churchapps/helpers";
import { copyArrangementName } from "../arrangementCopy";
import { ChordProHelper } from "../../../helpers/ChordProHelper";
import { ApiHelper, Locale, UserHelper, Permissions } from "@churchapps/apphelper";
import { Stack, Box, Alert, Button, FormControl, InputLabel, MenuItem, Select, Typography, type SelectChangeEvent } from "@mui/material";
import { RecordHeading, TextAction } from "../../../components/ui";
import { Keys } from "./Keys";
import { ArrangementEdit } from "./ArrangementEdit";

interface Props {
  arrangement: ArrangementInterface;
  songDetailId?: string; // the song's, for arrangements saved without their own
  reload: () => void;
  // Names of the song's arrangements, so a duplicate gets an unused name.
  arrangementNames?: string[];
  onDuplicated?: (arrangement: ArrangementInterface) => void;
}

export const Arrangement = memo((props: Props) => {
  const [songDetail, setSongDetail] = React.useState<SongDetailInterface | null>(null);
  const canEdit = UserHelper.checkAccess(Permissions.contentApi.content.edit);
  const [edit, setEdit] = React.useState(false);
  const [canImportLyrics, setCanImportLyrics] = React.useState(false);
  const [keyOffset, setKeyOffset] = React.useState(0);

  const formatSeconds = useCallback((seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins + ":" + (secs < 10 ? "0" : "") + secs;
  }, []);

  const getKeyOptions = useCallback(
    (originalIndex: number) =>
      ChordProHelper.keyNamesFor(songDetail?.keySignature).map((note, index) => (
        <MenuItem key={note} value={(index - originalIndex).toString()}>{note}</MenuItem>
      )),
    [songDetail?.keySignature]
  );

  const handleKeyChange = useCallback((e: SelectChangeEvent) => { setKeyOffset(parseInt(e.target.value)); }, []);

  const getKeySelect = useCallback(() => {
    const originalKey = songDetail?.keySignature;
    if (!originalKey) return null;
    const originalIndex = ChordProHelper.keyRoot(originalKey);
    if (originalIndex === undefined) return null;
    return (
      <FormControl size="small" sx={{ minWidth: 120, mb: 1 }}>
        <InputLabel id="keySignature">{Locale.label("songs.oldArrangement.key")}</InputLabel>
        <Select name="keySignature" labelId="keySignature" label={Locale.label("songs.oldArrangement.key")} value={keyOffset.toString()} onChange={handleKeyChange}>
          {getKeyOptions(originalIndex)}
        </Select>
      </FormControl>
    );
  }, [songDetail?.keySignature, keyOffset, handleKeyChange, getKeyOptions]);

  const songDetailId = props.arrangement?.songDetailId || props.songDetailId;
  const originalIndex = ChordProHelper.keyRoot(songDetail?.keySignature);
  const useFlats = originalIndex === undefined ? undefined : ChordProHelper.usesFlatsFor(songDetail?.keySignature, originalIndex + keyOffset);

  const loadData = useCallback(async () => {
    if (songDetailId) {
      const sd: SongDetailInterface = await ApiHelper.get("/songDetails/" + songDetailId, "ContentApi");
      setSongDetail(sd);
      setCanImportLyrics(!props.arrangement?.lyrics && !!sd?.praiseChartsId);
    } else {
      setSongDetail(null);
      setCanImportLyrics(false);
    }
  }, [props.arrangement, songDetailId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  //<DisplayBox headerText="Keys" headerIcon="music_note">
  //<PraiseChartsProducts praiseChartsId={songDetail?.praiseChartsId} />

  const importLyrics = useCallback(async () => {
    if (!songDetail?.praiseChartsId) return;

    const data: { details?: { lyrics?: string } } | null = await ApiHelper.get("/praiseCharts/raw/" + songDetail.praiseChartsId, "ContentApi");
    const lyrics = data?.details?.lyrics;
    if (!lyrics) {
      setCanImportLyrics(false);
      return;
    }
    const a = { ...props.arrangement };
    const lines = lyrics.split("\n");

    const newLines = [];
    let nextLineIsTitle = true;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (nextLineIsTitle) newLines.push(`[${line}]`);
      else newLines.push(line);
      nextLineIsTitle = line === "";
    }
    a.lyrics = newLines.join("\n").replaceAll("[]", "").trim();

    ApiHelper.post("/arrangements", [a], "ContentApi").then(() => {
      setCanImportLyrics(false);
      props.reload();
    });
  }, [songDetail?.praiseChartsId, props.arrangement, props.reload]);

  const [duplicating, setDuplicating] = React.useState(false);

  // Copies the arrangement's details, lyrics, keys and each key's links. Uploaded audio stays with the original.
  const handleDuplicate = useCallback(async () => {
    const source = props.arrangement;
    if (!source?.id || duplicating) return;
    setDuplicating(true);
    try {
      const copy: ArrangementInterface = {
        songId: source.songId,
        songDetailId: source.songDetailId || props.songDetailId,
        name: copyArrangementName(source.name, props.arrangementNames || [source.name], Locale.label("songs.arrangement.copySuffix", "copy")),
        lyrics: source.lyrics || "",
        bpm: source.bpm,
        seconds: source.seconds,
        meter: source.meter,
        sequence: source.sequence
      };
      const [saved]: ArrangementInterface[] = await ApiHelper.post("/arrangements", [copy], "ContentApi");
      const keys: ArrangementKeyInterface[] = await ApiHelper.get("/arrangementKeys/arrangement/" + source.id, "ContentApi");
      for (const k of keys || []) {
        const [newKey]: ArrangementKeyInterface[] = await ApiHelper.post("/arrangementKeys", [{ arrangementId: saved.id, keySignature: k.keySignature, shortDescription: k.shortDescription }], "ContentApi");
        const links: LinkInterface[] = await ApiHelper.get("/links?category=arrangementKey_" + k.id, "ContentApi");
        if (links?.length) {
          const copies = links.map(({ id: _id, churchId: _churchId, children: _children, ...rest }) => ({ ...rest, category: "arrangementKey_" + newKey.id }));
          await ApiHelper.post("/links", copies, "ContentApi");
        }
      }
      props.onDuplicated?.(saved);
    } finally {
      setDuplicating(false);
    }
  }, [props.arrangement, props.songDetailId, props.arrangementNames, props.onDuplicated, duplicating]);

  const handleSave = useCallback(
    () => {
      setEdit(false);
      props.reload();
    },
    [props.reload]
  );

  const arrangementCard = useMemo(
    () => (
      <Box component="section" data-testid="arrangement-view">
        <RecordHeading label={`${Locale.label("songs.arrangement.title")} · ${props.arrangement?.name}`}>
          {canEdit && <TextAction small onClick={() => setEdit(true)} data-testid="arrangement-edit-button">{Locale.label("common.edit")}</TextAction>}
          {canEdit && props.onDuplicated && <TextAction small onClick={handleDuplicate} disabled={duplicating} data-testid="arrangement-duplicate-button">{Locale.label("songs.arrangement.duplicate", "Duplicate")}</TextAction>}
        </RecordHeading>

        {(props.arrangement?.bpm || props.arrangement?.seconds || props.arrangement?.meter || props.arrangement?.sequence) && (
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            {[
              props.arrangement?.bpm ? `${props.arrangement.bpm} ${Locale.label("songs.details.bpm")}` : "",
              props.arrangement?.meter,
              props.arrangement?.seconds ? formatSeconds(props.arrangement.seconds) : "",
              props.arrangement?.sequence
            ].filter(Boolean).join(" · ")}
          </Typography>
        )}

        {canImportLyrics && canEdit && (
          <Alert
            severity="success"
            sx={{ mb: 2 }}
            action={
              <Button
                onClick={importLyrics}
                variant="contained"
                size="small">
                {Locale.label("songs.keys.import") || "Import"}
              </Button>
            }>
            {Locale.label("songs.keys.importPrompt") || "Lyrics are available for import from PraiseCharts."}
          </Alert>
        )}

        {getKeySelect()}

        <Box
          className="chordPro"
          sx={{
            backgroundColor: "var(--b1-canvas)",
            color: "text.primary",
            border: "1px solid",
            borderColor: "divider",
            borderRadius: "var(--b1-radius-control)",
            p: 2,
            minHeight: 200,
            maxHeight: 600,
            overflowY: "auto",
            fontFamily: "monospace",
            fontSize: "0.875rem",
            lineHeight: 1.6,
            "& pre": {
              margin: 0,
              whiteSpace: "pre-wrap"
            }
          }}
          dangerouslySetInnerHTML={{ __html: ChordProHelper.formatLyrics(props.arrangement?.lyrics || Locale.label("songs.arrangement.enterLyrics") || "Enter lyrics...", keyOffset, useFlats) }}
        />
      </Box>
    ),
    [
      props.arrangement, props.onDuplicated, canEdit, canImportLyrics, importLyrics, formatSeconds, keyOffset, useFlats, getKeySelect, handleDuplicate, duplicating
    ]
  );

  return (
    <Stack spacing={5}>
      {!edit || !canEdit ? arrangementCard : <ArrangementEdit arrangement={props.arrangement} onSave={handleSave} onCancel={() => setEdit(false)} />}
      <Keys arrangement={props.arrangement} songDetail={songDetail} />
    </Stack>
  );
});
