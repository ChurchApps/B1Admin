import { useHostFeatures } from "./helpers/useHostFeatures";
import * as React from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useCookies } from "react-cookie";
import { Locale } from "@churchapps/apphelper";
import { type UserInterface, type LoginUserChurchInterface, type PersonInterface } from "@churchapps/helpers";
import UserContext from "./UserContext";
import { LoginPage } from "@churchapps/apphelper/login";
import { Alert } from "@mui/material";
import { LoginHeroPanel } from "./components/LoginHeroPanel";

export const Login: React.FC = () => {
  const { noMail } = useHostFeatures();
  const [errors] = React.useState<string[]>([]);
  const location = useLocation();
  const navigate = useNavigate();
  const context = React.useContext(UserContext);
  const [cookies, , removeCookie] = useCookies(["jwt"]);

  const search = new URLSearchParams(window.location.search);
  const forceLogin = search.get("forceLogin") === "1";
  const forceLoginCleared = React.useRef(false);

  React.useEffect(() => {
    if (forceLogin && !forceLoginCleared.current) {
      forceLoginCleared.current = true;
      // Clear JWT cookie to force fresh login
      removeCookie("jwt", { path: "/" });
      // Clear user context
      if (context) {
        context.setUser(null as unknown as UserInterface);
        context.setUserChurch(null as unknown as LoginUserChurchInterface);
        context.setUserChurches(null as unknown as LoginUserChurchInterface[]);
      }
    }
  }, [forceLogin, context, removeCookie]);

  const fromLocation = location.state?.from;
  const fromUrl = fromLocation ? (fromLocation.pathname + (fromLocation.search || "") + (fromLocation.hash || "")) : null;
  const returnUrl = search.get("returnUrl") || fromUrl || "/";

  const handleRedirect = (url: string, _user?: UserInterface, _person?: PersonInterface, selected?: LoginUserChurchInterface, churches?: LoginUserChurchInterface[]) => {
    // Logout and protected routes remember the previous page. A user's own profile
    // has a different person ID in each church. Leave other people's links alone.
    const profile = /^\/people\/([^/?#]+)\/?(?:[?#].*)?$/.exec(url);
    if (profile && selected && selected.person?.id !== profile[1]
      && churches?.some(uc => uc.church.id !== selected.church.id && uc.person?.id === profile[1])) {
      navigate(selected.person?.id ? "/people/" + selected.person.id : "/", { replace: true });
      return;
    }
    navigate(url);
  };

  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  let jwt = forceLogin ? "" : (search.get("jwt") || hashParams.get("jwt") || cookies.jwt);
  let auth = search.get("auth");

  React.useEffect(() => {
    if (search.get("jwt") || hashParams.get("jwt")) {
      search.delete("jwt");
      const newUrl = window.location.pathname + (search.toString() ? "?" + search.toString() : "");
      window.history.replaceState(null, "", newUrl);
    }
  }, []);
  if (!jwt) jwt = "";
  if (!auth) auth = "";

  return (
    <div className="split-login-page" style={{ display: "flex", minHeight: "100vh" }}>
      <LoginHeroPanel />
      <div style={{ flex: 1, display: "flex", flexDirection: "column", backgroundColor: "var(--b1-surface)" }}>
        {process.env.REACT_APP_STAGE === "demo" && (
          <Alert severity="error" style={{ margin: "16px 16px 0" }}>
            <b>{Locale.label("app.login.demoLabel")}</b> {Locale.label("app.login.demoMessage")}
            <br />
            {Locale.label("app.login.demoTestChurch")}
            <br />
            <span dangerouslySetInnerHTML={{ __html: Locale.label("app.login.demoCredentials").replace("{email}", "<b>demo@b1.church</b>").replace("{password}", "<b>password</b>") }} />
          </Alert>
        )}
        {noMail && <style>{"#login-links #email-code-link, #login-links #forgot-password-link { display: none; }"}</style>}
        {noMail && <Alert severity="info" sx={{ m: 2 }}>
          This server does not send email. Create an account and set a password directly.
          Without a mailbox, use a unique local sign-in name such as alex@local.invalid in the email field.
          Save it along with your password. Email codes and password reset emails are unavailable.
        </Alert>}
        <LoginPage
          auth={auth}
          context={context!}
          jwt={jwt}
          appName="B1Admin"
          appUrl={window.location.href}
          callbackErrors={errors}
          returnUrl={returnUrl}
          handleRedirect={handleRedirect}
          defaultEmail={process.env.REACT_APP_STAGE === "demo" ? "demo@b1.church" : undefined}
          defaultPassword={process.env.REACT_APP_STAGE === "demo" ? "password" : undefined}
          showFooter={true}
          containerStyle={{ minHeight: "auto", flex: 1 }}
        />
      </div>
    </div>
  );
};
