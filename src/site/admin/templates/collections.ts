import { STOCK, button, card, row, text, type SectionContentDef, type TemplateElementDef } from "./sectionTemplates";
import type { SiteTemplateDef, SiteTemplatePageDef } from "./siteTemplates";

const band = (color: "dark" | "darkAccent" | "light" | "lightAccent", elements: TemplateElementDef[], center = false): SectionContentDef => ({
  section: {
    background: "var(--" + color + ")",
    textColor: color.startsWith("dark") ? "light" : "dark",
    // Leave top spacing to the renderer. Its first section clears the fixed navigation.
    styles: {
      all: { "padding-bottom": "72px", "text-align": center ? "center" : "left" },
      mobile: { "padding-bottom": "36px" }
    }
  },
  elements
});

const photo = (name: string, photoAlt: string): TemplateElementDef => ({ elementType: "image", answers: { photo: STOCK + "/1.78/" + name + ".png", photoAlt } });

const visit = button("Plan your visit", "/visit");
const schedule = band("light", [
  row([4, 4, 4], [
    [text("<h2>Sunday</h2><p>Gather for worship at 10 am.</p>")],
    [text("<h2>Location</h2><p>123 Main Street<br />Your City, ST 00000</p>")],
    [text("<h2>Families</h2><p>Meet our kids team in the lobby from 9:45 am.</p>")]
  ])
]);

const gatherings = band("lightAccent", [
  text("<h2>This month</h2>", "center"),
  row([6, 6], [
    [card("Community supper", "<p>First Wednesday, 6 pm</p><p>Share a meal at the long tables in the fellowship hall. Come hungry and bring a friend.</p>")],
    [card("Food pantry", "<p>Third Saturday, 9 am</p><p>Meet at the side entrance to pack groceries for our neighbors. Families are welcome.</p>")]
  ])
]);

const pages: SiteTemplatePageDef[] = [
  {
    titleKey: "visit",
    url: "/visit",
    navKey: "visit",
    navIcon: "location_on",
    sections: [
      band("dark", [text("<h1>Your first Sunday</h1><p>Start at the welcome desk by the front doors. We can show you around before worship.</p>", "center")], true),
      schedule,
      band("lightAccent", [
        row([6, 6], [
          [photo("worship2", "Sunday worship service")],
          [text("<h2>During worship</h2><p>We sing together, read Scripture and listen to a message. You can join in or simply listen.</p><h2>Afterwards</h2><p>Stay for coffee in the lobby. Our welcome team can introduce you to a small group.</p>"), button("Explore ministries", "/connect")]
        ])
      ])
    ]
  },
  {
    titleKey: "connect",
    url: "/connect",
    navKey: "connect",
    navIcon: "groups",
    sections: [
      band("darkAccent", [text("<h1>Life together</h1><p>Meet a few people who share your season of life.</p>", "center")], true),
      "ministriesCards",
      "groupsBrowser"
    ]
  },
  {
    titleKey: "gather",
    url: "/gather",
    navKey: "gather",
    navIcon: "event",
    sections: [
      band("dark", [text("<h1>Gather with us</h1><p>There is a seat for you at the table.</p>", "center")], true),
      gatherings,
      schedule
    ]
  },
  {
    titleKey: "messages",
    url: "/messages",
    navKey: "sermons",
    navIcon: "play_circle",
    sections: [
      band("darkAccent", [
        row([7, 5], [
          [text("<h1>Sunday messages</h1><p>Catch up on a Sunday you missed or revisit a favorite series.</p>")],
          [photo("bible2", "Bible study")]
        ])
      ]),
      "sermonsLatest",
      band("lightAccent", [text("<h2>Join us in person</h2><p>Sunday mornings at 10 am</p>", "center"), visit], true)
    ]
  }
];

// Bind a calendar only when explicitly chosen. Template definitions are shared by every picker.
export function withCalendar(page: SiteTemplatePageDef, calendarId: string): SiteTemplatePageDef {
  if (!calendarId || !page.sections?.includes(gatherings)) return page;
  return {
    ...page,
    sections: page.sections.map(section => section !== gatherings ? section : band("light", [
      text("<h2>Upcoming events</h2>", "center"),
      { elementType: "calendar", answers: { calendarType: "curated", calendarId, display: "upcoming", layout: "grid", itemCount: 6 } }
    ]))
  };
}

function collection(key: string, colors: string[], heading: string, body: string, radius: number, sections: SiteTemplatePageDef["sections"]): SiteTemplateDef {
  const [light, lightAccent, accent, darkAccent, dark] = colors;
  return {
    key,
    theme: {
      palette: { light, lightAccent, accent, darkAccent, dark, radius: { sm: radius + "px", md: radius * 2 + "px", lg: radius * 3 + "px", xl: radius * 4 + "px" } },
      fonts: { heading, body }
    },
    pages: [{ titleKey: "home", url: "/", navKey: "home", navIcon: "home", sections }, ...pages]
  };
}

export const collections = [
  collection("harbor", ["#ffffff", "#d9f1ed", "#00605f", "#114e59", "#092c38"], "Raleway", "Inter", 5, [
    band("lightAccent", [
      row([7, 5], [
        [text("<p>SUNDAYS AT 10 AM</p><h1>Room to breathe.</h1><p>Take an hour to slow down, hear a word of hope and meet a neighbor.</p>"), visit],
        [photo("baptize", "Baptism")]
      ])
    ]),
    schedule,
    "sermonsLatest"
  ]),
  collection("hearth", ["#fffdf7", "#fae7cd", "#973716", "#692811", "#321c11"], "Playfair Display", "Lato", 3, [
    band("darkAccent", [text("<p>WELCOME TO OUR TABLE</p><h1>Come for supper.<br />Stay for the stories.</h1><p>Once a month we turn our hall into a neighborhood dining room.</p>", "center")], true),
    gatherings,
    band("light", [row([5, 7], [[photo("hands", "Hands joined together")], [text("<h2>Sunday mornings</h2><p>We gather at 10 am for worship and coffee.</p>"), visit]])])
  ]),
  collection("grove", ["#ffffff", "#eef2cd", "#365b1b", "#344b28", "#152b1f"], "Poppins", "Open Sans", 9, [
    band("light", [
      row([5, 7], [
        [photo("lessons", "Children’s ministry")],
        [text("<h1>Growing up together</h1><p>From a child’s first Bible story to a grandparent’s weekly study, we learn from one another.</p>"), button("Find a group", "/connect")]
      ])
    ]),
    "ministriesCards",
    schedule
  ]),
  collection("signal", ["#ffffff", "#e4e1fc", "#5731aa", "#39237a", "#1c1336"], "Oswald", "Roboto", 1, [
    band("dark", [
      row([8, 4], [
        [text("<p>THE SUNDAY COLLECTION</p><h1>Listen again.</h1><p>Take this week’s message with you.</p>")],
        [button("Browse messages", "/messages", "outlined")]
      ])
    ]),
    "sermonsLatest",
    band("lightAccent", [text("<h2>Discuss a message</h2><p>Bring a question to a midweek gathering.</p>", "center"), button("Find a group", "/connect")], true)
  ]),
  collection("commons", ["#ffffff", "#ffe5ed", "#9c1045", "#671434", "#321428"], "Montserrat", "Lato", 6, [
    band("lightAccent", [text("<h1>Love our neighborhood.</h1><p>Pack groceries, cook dinner or get to know someone over a shared meal.</p>", "center"), button("See upcoming events", "/gather")], true),
    "galleryRow",
    "groupsBrowser",
    schedule
  ]),
  collection("chapel", ["#fffefa", "#efe9d9", "#374473", "#2b3863", "#19203b"], "Playfair Display", "Open Sans", 0, [
    band("light", [
      row([4, 8], [
        [text("<h1>Pray with us</h1><p>Scripture, hymns and quiet reflection every Sunday at 10 am.</p>"), visit],
        [photo("worship", "Congregation gathered for worship")]
      ])
    ]),
    band("dark", [text("<h2>“Be still, and know that I am God.”</h2><p>Psalm 46:10</p>", "center")], true),
    gatherings
  ])
];
