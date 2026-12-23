import React from "react";
import { Table, TableBody, TableCell, TableRow } from "@mui/material";
import type { ArrangementInterface, SongDetailInterface } from "../../helpers/Interfaces";
import { SongDetailLinks } from "./SongDetailLinks";
import { DateHelper, Locale } from "@churchapps/apphelper";

interface Props {
  songDetail: SongDetailInterface;
  // The plan's arrangement and key; their values win over the library's when set.
  arrangement?: ArrangementInterface | null;
  keySignature?: string;
}

export const SongDetails: React.FC<Props> = (props) => {
  const handleImageError = (e: React.SyntheticEvent<HTMLImageElement, Event>) => {
    e.currentTarget.style.display = "none";
  };

  const formatSeconds = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins + ":" + (secs < 10 ? "0" : "") + secs;
  };

  const getDetails = () => {
    const result: React.ReactElement[] = [];
    if (!props.songDetail) return result;
    const a = props.arrangement;
    const bpm = a?.bpm || props.songDetail.bpm;
    const keySignature = props.keySignature || props.songDetail.keySignature;
    const meter = a?.meter || props.songDetail.meter;
    const seconds = a?.seconds || props.songDetail.seconds;

    if (props.songDetail.artist) result.push(<TableRow key="artist"><TableCell><strong>{Locale.label("songs.details.artist")}</strong></TableCell><TableCell>{props.songDetail.artist}</TableCell></TableRow>);
    if (props.songDetail.releaseDate) {
      const d = new Date(props.songDetail.releaseDate);
      result.push(<TableRow key="releaseDate"><TableCell><strong>{Locale.label("songs.details.releaseDate")}</strong></TableCell><TableCell>{d.toLocaleDateString(DateHelper.locale)}</TableCell></TableRow>);
    }
    if (props.songDetail.album) result.push(<TableRow key="album"><TableCell><strong>{Locale.label("songs.details.album")}</strong></TableCell><TableCell>{props.songDetail.album}</TableCell></TableRow>);
    if (props.songDetail.language) result.push(<TableRow key="language"><TableCell><strong>{Locale.label("songs.details.language")}</strong></TableCell><TableCell>{props.songDetail.language}</TableCell></TableRow>);
    if (bpm) result.push(<TableRow key="bpm"><TableCell><strong>{Locale.label("songs.details.bpm")}</strong></TableCell><TableCell>{bpm}</TableCell></TableRow>);
    if (keySignature) result.push(<TableRow key="keySignature"><TableCell><strong>{Locale.label("songs.details.keySignature")}</strong></TableCell><TableCell>{keySignature}</TableCell></TableRow>);
    if (props.songDetail.tones) result.push(<TableRow key="tones"><TableCell><strong>{Locale.label("songs.details.keys")}</strong></TableCell><TableCell>{props.songDetail.tones}</TableCell></TableRow>);
    if (meter) result.push(<TableRow key="meter"><TableCell><strong>{Locale.label("songs.details.meter")}</strong></TableCell><TableCell>{meter}</TableCell></TableRow>);
    if (seconds) result.push(<TableRow key="seconds"><TableCell><strong>{Locale.label("songs.details.length")}</strong></TableCell><TableCell>{formatSeconds(seconds)}</TableCell></TableRow>);

    return result;
  };

  return (
    <>
      <h3>{props.songDetail?.title}</h3>
      {props.songDetail?.thumbnail && (
        <img
          src={props.songDetail.thumbnail}
          alt={props.songDetail?.title}
          style={{ display: "block", marginLeft: "auto", marginRight: "auto", maxWidth: "100%" }}
          onError={handleImageError}
        />
      )}
      <Table size="small">
        <TableBody>
          {getDetails()}
        </TableBody>
      </Table>
      <SongDetailLinks songDetail={props.songDetail} />
    </>
  );
};
