import { Button, Grid } from "@mui/material";
import { Locale } from "@churchapps/apphelper";
import type { GlobalStyleInterface } from "../../helpers/Interfaces";
import type { FontsInterface } from "./FontEdit";
import type { ColorInterface } from "./PaletteEdit";
import type { ChurchSettings } from "../types";

interface Props {
  globalStyle?: GlobalStyleInterface | null;
  churchSettings: ChurchSettings;
  churchName: string;
}

export function Preview(props: Props) {
  if (!props.globalStyle) return null;

  const fonts: FontsInterface = JSON.parse(props.globalStyle.fonts || "{}");
  const palette: ColorInterface = JSON.parse(props.globalStyle.palette as string);

  return (
    <>
      {props.globalStyle.customCss && <style>{`@scope (.site-appearance-preview) {\n${props.globalStyle.customCss}\n}`}</style>}
      <div className="site-appearance-preview" style={{ fontFamily: fonts.body, overflowWrap: "anywhere" }}>
        <div style={{ backgroundColor: palette.light, color: palette.darkAccent, padding: 20, borderRadius: 5 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, sm: 4 }}>
              <div style={{ fontSize: "1.5rem", fontWeight: "bold", color: palette.darkAccent }}>{props.churchName}</div>
            </Grid>
            <Grid size={{ xs: 12, sm: 8 }} sx={{ display: "flex", alignItems: "center", flexWrap: "wrap", justifyContent: { xs: "flex-start", sm: "flex-end" }, rowGap: 1 }}>
              <a href="#" style={{ marginRight: 20, color: palette.darkAccent }}>{Locale.label("site.stylePreview.location")}</a>
              <a href="#" style={{ marginRight: 20, color: palette.darkAccent }}>{Locale.label("site.stylePreview.serviceTimes")}</a>
              <a href="#" style={{ marginRight: 20, color: palette.darkAccent }}>{Locale.label("site.stylePreview.youth")}</a>
              <Button style={{ backgroundColor: palette.darkAccent, color: palette.light }} data-testid="preview-give-button">{Locale.label("site.stylePreview.give")}</Button>
            </Grid>
          </Grid>
        </div>
        <div style={{ padding: "clamp(12px, 5%, 50px)", backgroundColor: palette.accent }} data-testid="preview-hero">
          <div style={{ backgroundColor: palette.light, color: palette.darkAccent, textAlign: "center", opacity: 0.9, padding: "clamp(12px, 5%, 30px)" }}>
            <h1 style={{ fontFamily: fonts.heading }}>{Locale.label("site.stylePreview.welcome").replace("{church}", props.churchName || "")}</h1>
            <p>Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.</p>
            <Grid container spacing={3} style={{ paddingTop: 10 }}>
              <Grid size={{ xs: 12, sm: 6 }} sx={{ textAlign: { xs: "center", sm: "right" } }}>
                <Button style={{ backgroundColor: palette.accent, color: palette.light }} data-testid="preview-plan-visit-button">{Locale.label("site.stylePreview.planVisit")}</Button>
              </Grid>
              <Grid size={{ xs: 12, sm: 6 }} sx={{ textAlign: { xs: "center", sm: "left" } }}>
                <Button style={{ backgroundColor: palette.light, color: palette.accent, border: "2px solid " + palette.accent }} data-testid="preview-learn-story-button">{Locale.label("site.stylePreview.learnStory")}</Button>
              </Grid>
            </Grid>
          </div>
        </div>
        <div style={{ backgroundColor: palette.lightAccent, color: palette.dark, padding: 10, textAlign: "center" }}>
          <h1 style={{ fontFamily: fonts.heading }}>{Locale.label("site.stylePreview.ourStory")}</h1>
        </div>
        <div style={{ backgroundColor: palette.light, color: palette.dark, padding: 20 }}>
          <p>
            Lorem ipsum dolor sit amet, consectetur adipiscing elit, sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Vulputate ut
            pharetra sit amet aliquam id diam. Magna sit amet purus gravida. Urna molestie at elementum eu facilisis sed. Bibendum est ultricies integer
            quis auctor elit. Donec et odio pellentesque diam volutpat commodo sed. Dignissim suspendisse in est ante in nibh mauris. Elit ullamcorper
            dignissim cras tincidunt lobortis feugiat. Euismod elementum nisi quis eleifend quam adipiscing. Dictum varius duis at consectetur lorem.
          </p>
          <p>
            Quis viverra nibh cras pulvinar. Suspendisse interdum consectetur libero id faucibus nisl tincidunt. Neque ornare aenean euismod elementum
            nisi quis eleifend. Nec nam aliquam sem et tortor consequat. Eget nulla facilisi etiam dignissim diam. Mattis rhoncus urna neque viverra
            justo. Neque sodales ut etiam sit amet nisl purus. Consequat ac felis donec et odio pellentesque. Neque gravida in fermentum et sollicitudin
            ac orci. Non nisi est sit amet. Id aliquet lectus proin nibh nisl. Pharetra convallis posuere morbi leo urna molestie at elementum eu. Purus
            non enim praesent elementum. Blandit massa enim nec dui nunc. Condimentum vitae sapien pellentesque habitant morbi tristique senectus et.
            Adipiscing commodo elit at imperdiet dui. Nibh tortor id aliquet lectus.
          </p>
        </div>
        <div style={{ backgroundColor: palette.dark, color: palette.lightAccent, padding: 20 }}>
          <Grid container spacing={3}>
            <Grid size={{ xs: 12, sm: 3 }}>
              <div style={{ fontSize: "1.5rem", fontWeight: "bold", color: palette.light }}>{props.churchName}</div>
            </Grid>
            <Grid size={{ xs: 12, sm: 9 }} sx={{ alignSelf: "center", textAlign: { xs: "left", sm: "right" } }}>
              &copy; 2024 {props.churchName}
            </Grid>
          </Grid>
        </div>
      </div>
    </>
  );
}
