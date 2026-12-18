"use client";
import { useHostFeatures } from "../../helpers/useHostFeatures";
import { ButtonBase, Grid, TextField, Typography } from "@mui/material";
import { Search as SearchIcon } from "@mui/icons-material";
import React, { useState } from "react";
import { ApiHelper, Locale } from "@churchapps/apphelper";
import { CommonEnvironmentHelper } from "@churchapps/helpers";
import { AppIconButton } from "../ui/AppIconButton";

import { withBase } from "../../helpers/basePath";
import { templatePhotos } from "../../helpers/templatePhotos";

const sharedPhotos = Object.entries(templatePhotos).flatMap(([name, photo]) => [
  { name, alt: photo.alt },
  { name: photo.feature, alt: photo.featureAlt }
]);

interface Props {
  aspectRatio: number,
  onSelect: (img: string) => void,
  onStockSelect: (img: string) => void
}

interface SearchResult { description: string, url: string, photographer: string, photographerUrl: string, large: string, thumbnail: string }

export const StockPhotos: React.FC<Props> = (props: Props) => {
  const { photos } = useHostFeatures();
  const [images, setImages] = useState<string[]>([]);
  const [searchText, setSearchText] = useState("");
  const [searchResults, setSearchResults] = useState<SearchResult[] | null>(null);

  const contentRoot = CommonEnvironmentHelper.ContentRoot;

  const loadData = () => { ApiHelper.getAnonymous("/gallery/stock/" + props.aspectRatio.toString(), "ContentApi").then((data: { images: string[] }) => setImages(data.images)); };

  React.useEffect(loadData, [props.aspectRatio]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => { e.preventDefault(); setSearchText(e.currentTarget.value); };

  const handleSearch = (e: React.MouseEvent) => {
    if (e !== null) e.preventDefault();
    const term = searchText.trim();
    ApiHelper.post("/stock/search", { term: term }, "ContentApi").then((data: SearchResult[]) => { setSearchResults(data); });
  };

  const term = searchText.trim().toLowerCase();
  const matches = sharedPhotos.filter(photo => (photo.name + " " + photo.alt).toLowerCase().includes(term));

  const getImages = () => {
    if (searchResults) return getResults();
    else return getSuggested();
  };

  const getResults = () => {
    const result: React.ReactElement[] = [];
    searchResults?.forEach((p: SearchResult) => {
      result.push(<Grid size={{ xs: 12, md: 4 }}>
        <a href="about:blank" onClick={(e) => { e.preventDefault(); props.onStockSelect(p.large); }}>
          <img
            src={p.thumbnail}
            alt="stock"
            style={{
              width: "100%",
              height: "auto",
              maxWidth: "100%",
              display: "block"
            }}
          />
        </a>
        <div>
          <i style={{ fontSize: 12 }}>
            <a href={p.url} target="_blank" rel="noreferrer noopener">{Locale.label("stockPhotos.photoBy")}</a> <a href={p.photographerUrl} target="_blank" rel="noreferrer noopener">{p.photographer}</a></i>
        </div>
      </Grid>);
    });
    return result;
  };

  const getSuggested = () => {
    const result: React.ReactElement[] = [];
    images.forEach((img: string) => {
      result.push(<Grid size={{ xs: 12, md: 4 }}>
        <a href="about:blank" onClick={(e) => { e.preventDefault(); props.onSelect(contentRoot + "/" + img); }}>
          <img
            src={contentRoot + "/" + img}
            alt="stock"
            style={{
              width: "100%",
              height: "auto",
              maxWidth: "100%",
              display: "block"
            }}
          />
        </a>
      </Grid>);
    });
    return result;
  };

  return (<>
    <TextField fullWidth name="personAddText" label="Search Term" value={searchText} onChange={handleChange}
      InputProps={{ endAdornment: photos && <AppIconButton label={Locale.label("common.search")} icon={<SearchIcon />} id="searchButton" data-testid="search-button" onClick={handleSearch} /> }}
    />
    {matches.length > 0 && <>
      <Typography variant="subtitle2" sx={{ mt: 2, mb: 1 }}>{Locale.label("stockPhotos.templates")}</Typography>
      <Grid container spacing={1} data-testid="template-stock-photos" sx={{ mb: 2 }}>
        {matches.map(({ name, alt }) => {
          // Use the local copy so cropping works without cross-origin canvas access, including under /admin.
          const src = withBase("site-templates/" + name + ".webp");
          return <Grid key={name} size={{ xs: 6, sm: 4 }}>
            <ButtonBase onClick={() => props.onStockSelect(src)} sx={{ width: "100%", borderRadius: 1, overflow: "hidden", "&:focus-visible": { outline: "3px solid", outlineColor: "primary.main" } }}>
              <img src={src} alt={alt} style={{ width: "100%", aspectRatio: "3 / 2", objectFit: "cover", display: "block" }} />
            </ButtonBase>
          </Grid>;
        })}
      </Grid>
    </>}
    {searchResults && <div>{Locale.label("stockPhotos.providedBy")} <a href="https://pexels.com">Pexels</a>.</div>}
    <Grid container spacing={3} alignItems="center">
      {getImages()}
    </Grid>

  </>);
};
