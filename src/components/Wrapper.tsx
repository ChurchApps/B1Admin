import React from "react";
import { Locale } from "@churchapps/apphelper";
import { Box } from "@mui/material";
import { useLocation } from "react-router-dom";
import { Header } from "./Header";
import { DocChatWidget } from "./docChat";
import { BezChatWidget } from "./bezChat";
import { SuperBeeChatWidget } from "./superBeeChat";

interface Props {
  pageTitle?: string;
  children: React.ReactNode;
}

export const Wrapper: React.FC<Props> = (props) => {
  const params = new URLSearchParams(useLocation().search);

  const showHeader = params.get("hideHeader") !== "true";

  return (
    <>
      {showHeader && (
        <>
          <Box component="a" href="#main-content" onClick={(event) => { event.preventDefault(); document.getElementById("main-content")?.focus(); }} sx={{ position: "fixed", zIndex: "tooltip", top: 8, left: 8, bgcolor: "background.paper", color: "text.primary", p: 1.5, borderRadius: 1, transform: "translateY(-150%)", "&:focus": { transform: "none" } }}>
            {Locale.label("common.skipToContent")}
          </Box>
          <Header />
        </>
      )}

      <Box component="main" id="main-content" tabIndex={-1} sx={{ width: "100%" }}>
        {showHeader && <div id="appBarSpacer"></div>}
        {props.children}
      </Box>
      {showHeader && (
        process.env.REACT_APP_CHAT_MODE === "superbee" ? <SuperBeeChatWidget />
          : process.env.REACT_APP_CHAT_MODE === "bez" ? <BezChatWidget />
            : process.env.REACT_APP_CHAT_MODE === "standard" ? <DocChatWidget />
              : null
      )}
    </>
  );
};
