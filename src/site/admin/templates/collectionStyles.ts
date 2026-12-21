// Only these authored selectors are used in the picker. Never inject a church's custom CSS into Admin.
const treatments: Record<string, string> = {
  harbor: `
    .edition.wc-hero,.edition.wc-inside{background-position:50% 58%!important;box-shadow:inset 0 0 0 100vmax #062b3a40}
    .edition.wc-hero:before,.edition.wc-inside:before{background:linear-gradient(95deg,#052e38e6,transparent 95%)!important}
    .edition.wc-hero h1{font-weight:500!important;letter-spacing:-.071em!important}
    .edition.wc-hero .wc-label p:before{content:"";display:inline-block;width:3em;border-top:2px solid;margin-right:1em;vertical-align:middle}
    .edition.wc-quote h2{font:italic 400 clamp(28px,4cqw,58px)/1.22 Georgia,serif!important}
    .edition.wc-story img{border-radius:0 100px 0 0!important}
  `,
  hearth: `
    .edition.wc-hero .wc-photo img{aspect-ratio:1/1.13!important;border-radius:49% 49% 4px 4px!important;object-position:43% center;outline:1px solid #ae7359;outline-offset:8px}
    .edition.wc-hero .wc-photo{margin:12px}
    .edition.wc-hero h1,.edition.wc-inside h1{font-size:clamp(40px,5.7cqw,91px)!important;line-height:1.07!important;font-weight:400!important}
    .edition.wc-hero .wc-label p{border-bottom:1px solid #bb927e;padding-bottom:14px;display:inline-block}
    .edition.wc-quote h2{font-style:italic!important}
    .edition.wc-events .rowColumn{border-top:1px solid #bd9683}
  `,
  grove: `
    .edition.wc-hero .wc-photo{margin:3% 7% 5% 1%;position:relative;transform:rotate(-3deg)}
    .edition.wc-hero .wc-photo img{aspect-ratio:1.06!important;border-radius:46% 54% 45% 38%!important;box-shadow:9px 13px 0 #ffd16e}
    .edition.wc-hero .wc-photo:after{position:absolute;right:3%;bottom:-5%;width:21%;aspect-ratio:1;content:"";background:repeating-conic-gradient(#fb814b 0deg 12deg,transparent 12deg 36deg);border-radius:50%;transform:rotate(15deg)}
    .edition.wc-hero h1{font-size:clamp(46px,6.5cqw,100px)!important;letter-spacing:-.065em!important}
    .edition.wc-paths .rowColumn{background:#fff0be;border-radius:26px;padding:30px!important;margin-top:18px}
    .edition.wc-paths .rowColumn-1{background:#ffdbbd}
    .edition.wc-paths .rowColumn-2{background:#e1f1d1}
    .edition.wc-story img,.edition.wc-inside img{border-radius:32px!important}
  `,
  signal: `
    .edition.wc-hero:before,.edition.wc-inside:before{background:linear-gradient(90deg,#0d091bea,#0d091b55 72%)!important}
    .edition.wc-hero h1{font-size:clamp(68px,10cqw,160px)!important;line-height:.95!important;letter-spacing:-.045em!important}
    .edition :is(h1,h2,h3){text-transform:uppercase}
    .edition.wc-hero .wc-label p,.edition.wc-inside .wc-label p{color:#d2c5ff!important}
    .edition.wc-hero .wc-label p:before{content:"";display:inline-block;background:repeating-linear-gradient(110deg,#b69aff 0 4px,transparent 4px 7px);width:42px;height:15px;margin-right:14px;vertical-align:middle}
    .edition.wc-stripe{padding-block:20px!important}
    .edition.wc-stripe .wc-action{margin-top:0!important}
  `,
  commons: `
    .edition.wc-hero h1{font-size:clamp(54px,8.5cqw,128px)!important;line-height:.94!important;font-weight:900!important;letter-spacing:-.075em!important}
    .edition.wc-hero .wc-label p{border-bottom:2px solid;padding-bottom:16px}
    .edition.wc-hero .wc-photo img{aspect-ratio:2.8!important;object-position:center 30%}
    .edition.wc-hero .wc-photo{margin-top:28px}
    .edition.wc-hero{padding-bottom:0!important}
    .edition .wc-action :is(a,span){font-weight:800!important}
    .edition.wc-events h3{color:#193995!important}
  `,
  chapel: `
    .edition.wc-hero:before,.edition.wc-inside:before{background:linear-gradient(#0f18175e,#151b13bf 55%,#181914ba)!important}
    .edition.wc-hero,.edition.wc-inside{text-align:center!important}
    .edition.wc-hero h1{font-weight:400!important;letter-spacing:-.035em!important;font-size:clamp(54px,8cqw,126px)!important}
    .edition.wc-hero .wc-label:before{content:"";display:block;width:30px;height:45px;background:linear-gradient(#f4d19b,#f4d19b) center/3px 100% no-repeat,linear-gradient(#f4d19b,#f4d19b) center 13px/100% 3px no-repeat;margin:0 auto 20px}
    .edition.wc-hero .wc-label p{letter-spacing:.29em!important}
    .edition.wc-quote h2{font-style:italic!important;font-weight:400!important}
    .edition.wc-details .rowColumn{text-align:center;border-top:1px solid #9e956b}
    .edition.wc-details .rowColumn *{text-align:center!important}
  `
};

// Container units keep the design proportional inside the scaled picker as well as on the public page.
export function collectionCss(key: string, heading: string, body: string) {
  const serif = key === "hearth" || key === "chapel";
  const round = key === "grove" || key === "harbor";
  const center = key === "chapel";
  const nav = key === "signal" ? "#100e1b" : key === "commons" ? "#193995" : key === "chapel" ? "#202b24" : key === "hearth" ? "#fffbf2" : "#fff";
  const overlay = ["harbor", "signal", "chapel"].includes(key);
  const ink = ["signal", "commons", "chapel"].includes(key) ? "#fff" : "var(--dark)";
  const title = `"${heading}", ${serif ? "Georgia, serif" : key === "signal" ? "Impact, 'Arial Narrow', sans-serif" : "Arial, sans-serif"}`;
  return (`
    /* B1 collection: ${key} */
    body:has(.section.edition) #navbar${overlay ? ":not(.transparent)" : ""},.nav-edition{
      background:${nav}!important;color:${ink}!important;box-shadow:none!important;border-bottom:1px solid #81818133;
    }
    body:has(.section.edition) #navbar${overlay ? ":not(.transparent)" : ""} :is(a,#nav-menu,#headerLogo,#loginButton,#loginIcon),.nav-edition span{color:${ink}!important}
    body:has(.section.edition) #navbar [data-testid="header-church-name"]{font-size:clamp(18px,1.5vw,23px);line-height:1.08}
    body:has(.section.edition) #navbar nav a:hover{text-decoration:underline;text-underline-offset:5px}
    body:has(.section.edition) #navbar #headerLogo,.nav-edition .wc-name{font-family:${title}!important;letter-spacing:-.035em}
    body:has(.section.edition) #navbar nav a:not(#loginButton),.nav-edition .wc-links{
      ${serif || key === "signal" ? "text-transform:uppercase;letter-spacing:.11em;font-size:12px!important;" : "font-weight:600;"}
    }
    .edition{container-type:inline-size;position:relative;background-size:cover;background-position:center;isolation:isolate;color:var(--dark)!important}
    .edition.wc-inverse{color:var(--light)!important}
    .edition:is(.wc-hero,.wc-inside).wc-inverse:before{content:"";position:absolute;inset:0;opacity:1!important;z-index:0;pointer-events:none}
    .edition>.MuiContainer-root{position:relative;z-index:1}
    .edition:not(.wc-hero,.wc-inside){padding-block:clamp(48px,6vw,94px)!important}
    .edition.wc-hero,.edition.wc-inside{padding-bottom:clamp(42px,6vw,96px)}
    .edition.wc-hero>div:first-child,.edition.wc-inside>div:first-child{padding-top:clamp(18px,3cqw,54px)}
    .edition.wc-hero.wc-inverse>div:first-child{padding-block:clamp(45px,6cqw,108px)}
    .edition :is(h1,h2,h3){font-family:${title}!important;line-height:1.05!important;letter-spacing:-.045em!important;margin:0 0 .36em!important;text-wrap:balance}
    .edition:not(.wc-library) :is(h1,h2,h3,p){color:var(--dark)!important}
    .edition.wc-inverse :is(h1,h2,h3,p){color:var(--light)!important}
    .edition h1{font-size:clamp(46px,7.65cqw,118px)!important}
    .edition.wc-inside h1{font-size:clamp(38px,5.5cqw,82px)!important}
    .edition h2{font-size:clamp(32px,4.2cqw,62px)!important}
    .edition h3{font-size:clamp(22px,2.35cqw,34px)!important}
    .edition p{font-family:"${body}",Arial,sans-serif!important;font-size:clamp(16px,1.48cqw,21px)!important;line-height:1.55!important;max-width:43ch;margin:0 0 .7em!important}
    .edition.wc-hero p{max-width:38ch}
    .edition:is(.wc-close,.wc-quote) :is(p,h2),.edition.wc-inside.wc-inverse:not(.wc-signal) p${center ? ",.edition.wc-hero p" : ""}{margin-inline:auto!important;max-width:36ch}
    .edition .wc-label p{font-size:clamp(11px,1cqw,14px)!important;letter-spacing:.16em;text-transform:uppercase;font-weight:700;line-height:1.5!important;margin-bottom:1.25em!important}
    .edition .wc-action{margin-top:22px}
    .edition .wc-action :is(a,span){display:inline-flex;align-items:center;font:700 15px/1.4 "${body}",sans-serif!important;padding:14px 25px!important;border-radius:${round ? 40 : serif ? 2 : 0}px!important;text-transform:none!important;box-shadow:none!important;letter-spacing:.015em!important;background:var(--accent)!important;color:#fff!important}
    .edition.wc-inverse .wc-action :is(a,span){background:${key === "signal" ? "#d6caff" : key === "chapel" ? "#f4dcae" : "var(--light)"}!important;color:var(--dark)!important}
    .edition .wc-action a:hover{filter:brightness(.9)}
    .edition .wc-photo img{display:block;object-fit:cover;width:100%!important;height:auto!important;aspect-ratio:1.48!important;border-radius:0!important}
    .edition .rowColumn{align-self:center;min-width:0;box-sizing:border-box;padding:14px}
    .edition.wc-details,.edition.wc-stripe{padding-block:32px!important}
    .edition.wc-details p{font-size:16px!important}
    .edition.wc-details .wc-label p{font-size:12px!important}
    .edition.wc-events .rowColumn{padding-block:24px}
    .edition.wc-story .rowColumn:has(h2){padding-inline:4%}
    .edition .rowColumn:has(.wc-photo){overflow:visible!important}
    ${treatments[key]}
    @container (max-width:650px){
      .edition .rowColumn{padding:10px 0}
      .edition.wc-hero .wc-photo img{aspect-ratio:1.55!important}
      .edition.wc-hero.wc-hearth .wc-photo img{aspect-ratio:1.1!important}
      .edition.wc-hero.wc-commons .wc-photo img{aspect-ratio:1.25!important}
      .edition.wc-hero.wc-grove .wc-photo{margin-bottom:24px}
      .edition.wc-details .rowColumn+.rowColumn{border-top:1px solid #8886;margin-top:8px;padding-top:24px}
    }
  `).replaceAll(".edition", ".wc-" + key).replaceAll(".nav-edition", ".nav-" + key);
}
