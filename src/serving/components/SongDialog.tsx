import React, { useEffect } from "react";
import { Button, Dialog, DialogActions, DialogContent, DialogTitle, FormControl, Grid, InputLabel, MenuItem, Select, type SelectChangeEvent } from "@mui/material";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import type { FileInterface, LinkInterface } from "@churchapps/helpers";
import type { ArrangementInterface, ArrangementKeyInterface, SongDetailInterface } from "../../helpers/Interfaces";
import { SongDetails } from "./SongDetails";
import { ChordProHelper } from "../../helpers/ChordProHelper";
import { PraiseChartsHelper } from "../../helpers/PraiseChartsHelper";

interface PraiseChartsProduct {
  name: string;
  file_type: string;
  download: string;
}

interface Props {
  arrangementKeyId?: string;
  onClose: () => void;
}

export const SongDialog: React.FC<Props> = (props) => {
  const [arrangementKey, setArrangementKey] = React.useState<ArrangementKeyInterface | null>(null);
  const [arrangement, setArrangement] = React.useState<ArrangementInterface | null>(null);
  const [songDetail, setSongDetail] = React.useState<SongDetailInterface | null>(null);
  const [products, setProducts] = React.useState<PraiseChartsProduct[]>([]);
  const [links, setLinks] = React.useState<LinkInterface[]>([]);
  const [audioFiles, setAudioFiles] = React.useState<FileInterface[]>([]);
  const [keyOffset, setKeyOffset] = React.useState(0);
  const [planKeyOffset, setPlanKeyOffset] = React.useState(0);

  const loadData = async () => {
    if (!props.arrangementKeyId) return;
    const ak = await ApiHelper.get("/arrangementKeys/" + props.arrangementKeyId, "ContentApi");
    setArrangementKey(ak);
    const arr = await ApiHelper.get("/arrangements/" + ak.arrangementId, "ContentApi");
    setArrangement(arr);
    const sd = await ApiHelper.get("/songDetails/" + arr.songDetailId, "ContentApi");
    setSongDetail(sd);
    const files = await ApiHelper.get("/files/arrangement/" + arr.id, "ContentApi");
    setAudioFiles(files || []);
  };

  const download = async (product: PraiseChartsProduct) => {
    const qs = product.download.split("?")[1].split("&");
    const skus = qs[0].split("=")[1];
    const keys = qs[1].split("=")[1];
    const url = await PraiseChartsHelper.download(skus, product.name + "." + product.file_type, keys);
    window.open(url, "_blank");
  };

  const listProducts = () => (
    <ul>
      {products.map((p, i) => (
        <li key={i}>
          <a href="about:blank" onClick={(e) => { e.preventDefault(); download(p); }}>
            {p.name}
          </a>
        </li>
      ))}
    </ul>
  );

  const listLinks = () => (
    <ul>
      {links.map((l) => (
        <li key={l.id}>
          <a href={/^https?:\/\//i.test(l.url || "") || /^mailto:/i.test(l.url || "") ? l.url : "#"} target="_blank" rel="noreferrer">{l.text}</a>
        </li>
      ))}
    </ul>
  );

  const listAudioFiles = () => (
    <ul>
      {audioFiles.map((f) => (
        <li key={f.id}>
          {f.fileName}
          <audio controls preload="none" src={f.contentPath} style={{ width: "100%", maxWidth: 420, display: "block", marginTop: 4 }} />
        </li>
      ))}
    </ul>
  );

  const loadPraiseCharts = async () => {
    if (arrangementKey && songDetail?.praiseChartsId) {
      const data = await ApiHelper.get("/praiseCharts/arrangement/raw/" + songDetail.praiseChartsId + "?keys=" + arrangementKey.keySignature, "ContentApi");
      const prods = data[arrangementKey.keySignature || ""];
      if (prods) setProducts(prods);
      else setProducts([]);
    }
  };

  const loadLinks = () => {
    if (arrangementKey) {
      ApiHelper.get("/links?category=arrangementKey_" + arrangementKey.id, "ContentApi").then((data: LinkInterface[]) => {
        setLinks(data);
      });
    }
  };

  useEffect(() => {
    loadData();
  }, [props.arrangementKeyId]);

  // Open in the key chosen for the plan, not the library's key.
  useEffect(() => {
    const from = ChordProHelper.keyRoot(songDetail?.keySignature);
    const to = ChordProHelper.keyRoot(arrangementKey?.keySignature);
    const offset = from === undefined || to === undefined ? 0 : to - from;
    setPlanKeyOffset(offset);
    setKeyOffset(offset);
  }, [arrangementKey, songDetail]);

  useEffect(() => {
    if (songDetail && arrangementKey) {
      loadPraiseCharts();
      loadLinks();
    }
  }, [arrangementKey, songDetail]);

  const getKeyOptions = (originalIndex: number) =>
    ChordProHelper.keyNamesFor(songDetail?.keySignature).map((note, index) => (
      <MenuItem key={note} value={(index - originalIndex).toString()}>{note}</MenuItem>
    ));

  const originalKeyIndex = ChordProHelper.keyRoot(songDetail?.keySignature);
  const useFlats = originalKeyIndex === undefined ? undefined : ChordProHelper.usesFlatsFor(songDetail?.keySignature, originalKeyIndex + keyOffset);

  const shownKey = originalKeyIndex !== undefined && keyOffset !== planKeyOffset
    ? ChordProHelper.keyNamesFor(songDetail?.keySignature)[(((originalKeyIndex + keyOffset) % 12) + 12) % 12]
    : (arrangementKey?.keySignature || songDetail?.keySignature);

  const handleKeyChange = (e: SelectChangeEvent) => { setKeyOffset(parseInt(e.target.value)); };

  const getKeySelect = () => {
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
  };

  return (
    <Dialog open={true} onClose={props.onClose} fullWidth maxWidth="lg">
      <DialogTitle>{songDetail?.title || Locale.label("plans.songDialog.fallbackTitle")}</DialogTitle>
      <DialogContent>
        <Grid container spacing={3}>
          <Grid size={{ xs: 12, md: 9 }}>
            {(products?.length > 0 || links.length > 0 || audioFiles.length > 0) && (
              <>
                <h3>{Locale.label("plans.songDialog.files")}</h3>
                {listProducts()}
                {listLinks()}
                {listAudioFiles()}
              </>
            )}

            {arrangement?.lyrics && (
              <>
                <h3>{Locale.label("plans.songDialog.lyrics")}</h3>
                {getKeySelect()}
                <div className="chordPro" dangerouslySetInnerHTML={{ __html: ChordProHelper.formatLyrics(arrangement?.lyrics, keyOffset, useFlats) }} />
              </>
            )}
          </Grid>
          <Grid size={{ xs: 12, md: 3 }}>
            <SongDetails songDetail={songDetail as SongDetailInterface} arrangement={arrangement} keySignature={shownKey} />
          </Grid>
        </Grid>
      </DialogContent>
      <DialogActions>
        <Button variant="outlined" onClick={props.onClose}>{Locale.label("plans.songDialog.close")}</Button>
      </DialogActions>
    </Dialog>
  );
};
