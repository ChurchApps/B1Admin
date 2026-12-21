// Run from the B1Admin root with node tests/template-gallery.mjs. No API or external resources required.
import assert from "node:assert/strict";
import { build } from "esbuild";
import { chromium } from "@playwright/test";

const bundle = await build({
  bundle: true,
  write: false,
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  stdin: {
    loader: "tsx",
    resolveDir: process.cwd(),
    contents: `
      import {createRoot} from "react-dom/client";
      import {CssBaseline} from "@mui/material";
      import {SiteTemplatePicker} from "./src/site/admin/templates/SiteTemplatePicker";
      window.posts = [];
      createRoot(document.getElementById("root")).render(<><CssBaseline /><SiteTemplatePicker open siteId="branch"
        onClose={()=>{}} updatedCallback={id=>window.complete=id} /></>);
    `
  },
  plugins: [{
    name: "local-fixture",
    setup(b) {
      b.onResolve({filter: /^@churchapps\/apphelper$/}, () => ({path:"mock",namespace:"fixture"}));
      b.onLoad({filter: /.*/,namespace:"fixture"}, () => ({
        resolveDir: process.cwd(),
        contents: `
          import labels from "./public/locales/en.json";
          export const UserHelper = { currentUserChurch: { church: { id:"fixture", name:"Community Church" } } };
          export const ErrorMessages = () => null;
          export const Locale = {label: key=>key.split(".").reduce((v,k)=>v[k], labels)};
          export const ApiHelper = {
            get: async path => {
              // A new site gets the Api's default style, which has no id.
              if (path.startsWith("/globalStyles")) return window.existing ? {id:"gs", siteId:"branch", palette:"{}"}
                : {fonts:JSON.stringify({body:"Roboto",heading:"Roboto"}), palette:JSON.stringify({light:"#FFFFFF",lightAccent:"#DDDDDD",accent:"#0000DD",darkAccent:"#9999DD",dark:"#000000"}), customCss:"", customJS:""};
              if (path.startsWith("/pages") && window.existing) return [{url:"/"}];
              if (path.startsWith("/curatedCalendars")) return [{id:"cal", name:"Public calendar"}];
              return [];
            },
            post: async (path, data) => {
              window.posts.push({path,data});
              return [{id:"id-" + window.posts.length}];
            }
          };
        `
      }));
    }
  }]
});

function luminance(hex) {
  const [r,g,b] = hex.slice(1).match(/../g).map(channel => {
    const c = parseInt(channel,16)/255;
    return c <= 0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4;
  });
  return 0.2126*r + 0.7152*g + 0.0722*b;
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on("pageerror", err => errors.push(err.message));
  await page.route("**/*", route => route.abort());
  const button = name => page.getByRole("button", {name, exact:true});
  for (const name of ["Harbor","Hearth","Grove","Signal","Commons","Chapel","Classic"]) {
    const existing = name === "Classic";
    const calendar = ["Harbor", "Hearth"].includes(name);
    await page.goto("about:blank");
    await page.setContent('<html lang="en"><body><div id="root"></div></body></html>');
    await page.evaluate(value => { window.existing = value; },existing);
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await button(name).focus();
    await page.keyboard.press("Enter");
    await page.getByRole("heading", {name,exact:true}).waitFor();
    if (calendar) {
      await page.getByRole("combobox").click();
      await page.getByRole("option",{name:"Public calendar"}).click();
    }
    for (const [mode,width] of [["Desktop",1280],["Phone",360]]) {
      await page.setViewportSize({width,height:800});
      await button(mode).click();
      for (const title of existing ? ["About Us"] : ["Home","Plan Your Visit","Connect","Events","Messages"]) {
        await button(title).click();
        await page.waitForFunction(() => document.querySelector(".miniText")?.getBoundingClientRect().height > 0);
        const metrics = await page.getByRole("dialog").evaluate(dialog => {
          const design = dialog.querySelector(".miniText").closest('[aria-hidden="true"]').firstElementChild;
          return [dialog.scrollWidth - dialog.clientWidth, design.clientWidth, design.scrollWidth - design.clientWidth];
        });
        assert.deepEqual(metrics,[0,mode === "Phone" ? 390 : 800,0],name + "/" + mode + "/" + title);
      }
    }
    if (existing) {
      await button("Back").click();
      await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "Classic");
      await page.keyboard.press("Space");
    }
    await button("Create Site").click();
    await page.waitForFunction(() => window.complete);
    const posts = await page.evaluate(() => window.posts);
    const payload = path => posts.filter(p => p.path === path).map(p => p.data);
    assert.equal(payload("/globalStyles").length,existing ? 0 : 1);
    const pages = payload("/pages").flat();
    assert.ok(pages.every(p => p.siteId === "branch"));
    if (existing) assert.deepEqual(pages.map(p=>p.url), ["/about","/visit"]);
    else {
      const css=payload("/globalStyles")[0][0].customCss;
      assert.ok(css.includes(".wc-"+name.toLowerCase()+".wc-hero"));
      assert.ok(css.includes("@container"));
      const {light,lightAccent,accent,darkAccent,dark} = JSON.parse(payload("/globalStyles")[0][0].palette);
      assert.notEqual(light, "#FFFFFF", name + " kept the default palette");
      assert.notEqual(JSON.parse(payload("/globalStyles")[0][0].fonts).heading, "Roboto", name + " kept the default fonts");
      for (const [bg,fg] of [[light,dark],[lightAccent,dark],[light,accent],[light,darkAccent],[lightAccent,accent]]) {
        assert.ok((luminance(bg)+0.05)/(luminance(fg)+0.05)>=4.5, name + " low contrast " + bg + " " + fg);
      }
      const urls = pages.map(p=>p.url);
      assert.deepEqual(urls,["/","/visit","/connect","/gather","/messages"]);
      const sections = payload("/sections/tree").map(p=>p.section);
      const first = sections.filter(s => s.sort === 1);
      assert.equal(first.length, 5);
      for (const section of first) {
        for (const styles of Object.values(JSON.parse(section.stylesJSON || "{}"))) {
          assert.equal(styles["padding-top"], undefined, "preserve fixed header clearance on each page");
        }
      }
      const flatten = elements => elements.flatMap(e=>[e,...flatten(e.elements||[])]);
      const elements = sections.flatMap(s=>flatten(s.elements));
      assert.equal(elements.filter(e=>e.elementType==="calendar" && JSON.parse(e.answersJSON).calendarId==="cal").length,calendar ? (name==="Hearth" ? 3 : 2) : 0);
      assert.equal(elements.filter(e=>JSON.parse(e.answersJSON).text?.includes("<h1>")).length,5);
      for (const e of elements) {
        const a=JSON.parse(e.answersJSON);
        if (a.photo) assert.ok(a.photoAlt);
        if (a.buttonLinkUrl) assert.ok(urls.includes(a.buttonLinkUrl));
        if (e.elementType==="column") assert.equal(a.mobileSize,12);
      }
    }
    console.log(name,"passed");
  }
  assert.deepEqual(errors,[]);
} finally {
  await browser.close();
}
