import { collectionCss } from "./collectionStyles";
import { STOCK, button, row, text, type SectionContentDef, type TemplateElementDef } from "./sectionTemplates";
import type { SiteTemplateDef, SiteTemplatePageDef } from "./siteTemplates";

type Color = "light" | "lightAccent" | "dark" | "darkAccent";
type Element = TemplateElementDef;
type Story = [string, string, string];
type Event = [string, string, string];
interface Edition {
  key: string;
  colors: [string, string, string, string, string];
  fonts: [string, string];
  alt: string;
  feature: [string, string];
  story: Story;
  visit: string;
  connect: Story;
  events: [Event, Event];
  messages: string;
}

const editions: Edition[] = [
  {
    key: "harbor",
    colors: ["#f9fcfa", "#dceeea", "#00605f", "#104948", "#092f35"],
    fonts: ["DM Sans", "DM Sans"],
    feature: ["harbor-walk", "Friends walking along a rocky beach at sunset"],
    alt: "Waves breaking along the coast at sunset",
    story: ["Sunday worship   /   10 am", "Room to<br> breathe.", "A church by the water for people finding their way back to faith."],
    visit: "Your first Sunday by the water",
    connect: ["Beyond Sunday", "A walk along the shore", "On Saturday mornings we meet by the church steps for a slow walk, a cup of coffee and a chance to pray together."],
    events: [["Saturday · 8 am", "Shoreline walk", "Bring a mug and meet on the front steps. We’ll follow the path along the water."], ["Wednesday · 7 pm", "Evening prayer", "Spend half an hour with a psalm and a little silence in the chapel."]],
    messages: "A word for the week"
  },
  {
    key: "hearth",
    colors: ["#fffbf2", "#f7e7d4", "#913b25", "#74311d", "#3c2119"],
    fonts: ["Playfair Display", "Lato"],
    feature: ["hearth-kitchen", "Two volunteers making bread in the church kitchen"],
    alt: "Neighbors sharing bread around a long table in a sunlit hall",
    story: ["Faith around the table", "There’s room<br> at our table.", "We gather for worship on Sundays and share a meal with our neighbors every Wednesday."],
    visit: "From the pew to the table",
    connect: ["Community kitchen", "Cook with us", "Come early on Wednesday to chop vegetables, set out plates or bake bread. Our kitchen team will find you an apron."],
    events: [["Wednesday · 6 pm", "Neighborhood supper", "Follow the smell of warm bread into the hall. Come on your own or bring the whole family."], ["Sunday · 11:15 am", "Coffee with the pastor", "Stay after worship for coffee, a slice of cake and an open conversation about our church."]],
    messages: "Stories from the pulpit"
  },
  {
    key: "grove",
    colors: ["#fffef6", "#e1f1d1", "#255a3c", "#234f39", "#153c2e"],
    fonts: ["DM Sans", "Open Sans"],
    feature: ["grove-garden", "A mother and daughter planting a seedling"],
    alt: "Children and a teacher making crafts at a picnic table under a tree",
    story: ["Sundays at 10 am", "Faith grows<br> together.", "A place for curious kids, their grown-ups and everyone in between."],
    visit: "Bring the whole family",
    connect: ["Family ministries", "From little seeds to tall trees", "Our youngest kids explore Bible stories through play. Older students meet in small groups and help care for our community garden."],
    events: [["Saturday · 10 am", "Garden morning", "Plant herbs and learn what’s in season. We have small tools for little hands."], ["Sunday · Noon", "Picnic on the lawn", "Pack a blanket for lunch under the trees. Look for the games beside the garden."]],
    messages: "Big questions, living faith"
  },
  {
    key: "signal",
    colors: ["#ffffff", "#ede8fe", "#5829b1", "#302155", "#100e1b"],
    fonts: ["Oswald", "Inter"],
    feature: ["signal-mixer", "An audio engineer at the mixing console"],
    alt: "Hands raised in worship beneath violet stage lights",
    story: ["Sunday sessions  /  10 am", "Faith in<br> motion", "Join the room on Sunday or take a message into your week."],
    visit: "In the room",
    connect: ["Creative teams", "Behind the sound", "Visit a rehearsal to see how our musicians, sound engineers and camera operators put a Sunday service together."],
    events: [["Thursday · 7 pm", "Open rehearsal", "Meet the worship team in the auditorium. Bring an instrument or listen from the floor."], ["Sunday · 6 pm", "Acoustic night", "An unplugged set of familiar songs and prayers in the round."]],
    messages: "Message archive"
  },
  {
    key: "commons",
    colors: ["#fffdf5", "#ffdf76", "#1837a2", "#193995", "#102456"],
    fonts: ["Montserrat", "Inter"],
    feature: ["commons-pantry", "Volunteers handing out groceries at a produce stand"],
    alt: "Volunteers packing oranges together outside a neighborhood food pantry",
    story: ["Our neighborhood • Our church", "Love lives<br> here.", "Put faith to work on your block. Pack a box, serve a meal or join us for worship."],
    visit: "Meet us on the corner",
    connect: ["Serve locally", "One Saturday can feed a family", "Join our pantry team to sort produce, fill bags and deliver groceries to neighbors who can’t make the trip."],
    events: [["Saturday · 9 am", "Pantry packing day", "Meet by the loading doors to sort fresh produce. The first shift finishes at noon."], ["Tuesday · 5 pm", "Homework club", "Spend an hour reading with local students. Ask the team about volunteer screening before your first shift."]],
    messages: "Faith on the block"
  },
  {
    key: "chapel",
    colors: ["#fcfaf3", "#efebdd", "#445038", "#384332", "#202b24"],
    fonts: ["Cormorant Garamond", "Lato"],
    feature: ["chapel-choir", "The parish choir singing together"],
    alt: "Sunlight filtering through the stained glass of a stone chapel",
    story: ["Sunday • 10 o’clock", "A house of prayer", "Scripture, hymns and quiet reflection in the heart of the parish."],
    visit: "Worship in the chapel",
    connect: ["Parish life", "Sing with the choir", "We rehearse in the choir stalls on Thursday evenings. Come and sit beside a regular singer to learn the music for Sunday."],
    events: [["Thursday · 6 pm", "Choir rehearsal", "Enter through the courtyard. We’ll have a hymnal and a seat waiting for you."], ["Sunday · 5 pm", "Choral evensong", "End the day with sung psalms, readings and candlelight in the nave."]],
    messages: "Sermons & readings"
  }
];

const image = (key: string) => "https://admin.b1.church/site-templates/" + key + ".webp";
const photo = (src: string, photoAlt: string): Element => ({ elementType: "image", answers: { photo: src, photoAlt, cssClass: "wc-photo" } });
const stock = (name: string, alt: string) => photo(STOCK + "/1.78/" + name + ".png", alt);
const label = (caption: string, center = false): Element => ({ elementType: "text", answers: { text: "<p>" + caption + "</p>", textAlignment: center ? "center" : "left", cssClass: "wc-label" } });
const cta = (caption: string, url: string, center = false): Element => {
  const action = button(caption, url);
  return { ...action, answers: { ...action.answers, buttonLinkAlign: center ? "center" : "left", cssClass: "wc-action" } };
};
const welcome = (e: Edition, center = false) => [
  label(e.story[0], center),
  text("<h1>" + e.story[1] + "</h1><p>" + e.story[2] + "</p>", center ? "center" : "left")
];
const section = (key: string, role: string, tone: Color, elements: Element[], backdrop = false): SectionContentDef => ({
  section: {
    background: backdrop ? image(key) : "var(--" + tone + ")",
    textColor: tone.startsWith("dark") ? "light" : "dark",
    answers: {
      cssClass: "wc-" + key + " wc-" + role + (tone.startsWith("dark") ? " wc-inverse" : ""),
      ...(backdrop ? { backgroundOpacity: "0.01", overlayColor: "transparent" } : {})
    }
  },
  elements
});

function collection(e: Edition): SiteTemplateDef {
  const { key, colors: [light, lightAccent, accent, darkAccent, dark], fonts: [heading, body] } = e;
  const band = (role: string, tone: Color, items: Element[], bg = false) => section(key, role, tone, items, bg);
  const portrait = photo(image(key), e.alt);
  const feature = photo(image(e.feature[0]), e.feature[1]);
  const visit = cta("Plan your visit", "/visit");
  const listen = cta("Browse messages", "/messages");
  const join = cta("Find a group", "/connect");
  const schedule = band("details", key === "commons" ? "darkAccent" : key === "chapel" ? "light" : "lightAccent", [
    row([4, 4, 4], [
      [label("Worship"), text("<h3>Sunday, 10 am</h3><p>Coffee follows the service.</p>")],
      [label("Find us"), text("<h3>123 Main Street</h3><p>Enter through the front doors.</p>")],
      [label("With children"), text("<h3>Kids check-in</h3><p>Meet our team at 9:45 am.</p>")]
    ])
  ]);
  const events = band("events", "light", [
    text("<h2>This week</h2>"),
    ...e.events.map(([when, title, description]) => row([4, 8], [[label(when)], [text("<h3>" + title + "</h3><p>" + description + "</p>")]]))
  ]);
  const story = band("story", "light", [
    row([6, 6], [
      [feature],
      [label(e.connect[0]), text("<h2>" + e.connect[1] + "</h2><p>" + e.connect[2] + "</p>"), join]
    ])
  ]);
  const messages = band("library", "light", [text("<h2>" + e.messages + "</h2>"), { elementType: "sermons", answers: {} }]);
  const close = band("close", "darkAccent", [label("Sunday worship  /  10 am", true), text("<h2>" + e.visit + "</h2>", "center"), cta("Plan your visit", "/visit", true)]);
  const homes: Record<string, SectionContentDef[]> = {
    harbor: [
      band("hero", "dark", [...welcome(e), visit], true),
      schedule,
      band("quote", "light", [text("<h2>“Come to me, all you who are weary and burdened, and I will give you rest.”</h2>", "center"), label("Matthew 11:28", true)]),
      story,
      messages,
      close
    ],
    hearth: [
      band("hero", "light", [row([6, 6], [[...welcome(e), cta("Join us for supper", "/gather")], [portrait]])]),
      band("quote", "darkAccent", [label("A place for everyone", true), text("<h2>Sunday worship at ten.<br>Wednesday supper at six.</h2>", "center"), cta("Plan your visit", "/visit", true)]),
      events,
      story,
      messages
    ],
    grove: [
      band("hero", "lightAccent", [row([6, 6], [[portrait], [...welcome(e), cta("Explore our groups", "/connect")]])]),
      band("paths", "light", [
        text("<h2>Find your people</h2>", "center"), row([4, 4, 4], [
          [label("Kids"), text("<h3>Play & wonder</h3><p>Stories, songs and a place to ask why.</p>"), cta("First Sunday", "/visit")],
          [label("Students"), text("<h3>Grow together</h3><p>Bring a friend to our next gathering.</p>"), cta("What’s on", "/gather")],
          [label("Grown-ups"), text("<h3>Circle up</h3><p>Find friends for study and prayer.</p>"), join]
        ])
      ]),
      schedule,
      story,
      close
    ],
    signal: [
      band("hero", "dark", [...welcome(e), listen], true),
      band("stripe", "lightAccent", [row([8, 4], [[text("<h3>Sunday worship  /  10 am</h3>")], [visit]])]),
      messages,
      story,
      band("close", "dark", [text("<h2>Join the next session</h2>", "center"), cta("See the calendar", "/gather", true)])
    ],
    commons: [
      band("hero", "lightAccent", [label(e.story[0]), row([7, 5], [[text("<h1>" + e.story[1] + "</h1>")], [text("<p>" + e.story[2] + "</p>"), cta("See where to serve", "/gather")]]), portrait]),
      schedule,
      story,
      events,
      close
    ],
    chapel: [
      band("hero", "dark", [...welcome(e, true), cta("Order of worship", "/visit", true)], true),
      band("quote", "light", [label("Psalm 46:10", true), text("<h2>“Be still, and know that I am God.”</h2>", "center")]),
      schedule,
      events,
      story,
      messages
    ]
  };

  const intro = (title: string, caption: string, description: string, useFeature = false) => {
    const centered = key === "chapel" || key === "harbor";
    const copy = [label(caption, centered), text("<h1>" + title + "</h1><p>" + description + "</p>", centered ? "center" : "left")];
    if (centered || key === "signal") {
      const introBand = band("inside", "dark", copy, true);
      if (useFeature) introBand.section.background = image(e.feature[0]);
      return introBand;
    }
    return band("inside", key === "hearth" ? "light" : "lightAccent", [row([7, 5], [copy, [useFeature ? feature : portrait]])]);
  };
  return {
    key,
    theme: { customCss: collectionCss(key, heading, body), palette: { light, lightAccent, accent, darkAccent, dark }, fonts: { heading, body } },
    pages: [
      { titleKey: "home", url: "/", navKey: "home", navIcon: "home", sections: homes[key] },
      {
        titleKey: "visit",
        url: "/visit",
        navKey: "visit",
        navIcon: "location_on",
        sections: [
          intro(e.visit, "Plan your visit", "Come as you are. A greeter at the front doors can show you around before the service."),
          schedule,
          band("story", "light", [
            row([6, 6], [
              [label("During worship"), text("<h2>What to expect</h2><p>We sing together, read Scripture and listen to a message. You’re welcome to join in or simply listen.</p><p>Stay for coffee after the service. Ask a greeter to introduce you to a group leader.</p>"), listen],
              [stock("worship2", "A Sunday service")]
            ])
          ]),
          story
        ]
      },
      {
        titleKey: "connect",
        url: "/connect",
        navKey: "connect",
        navIcon: "groups",
        sections: [
          intro(e.connect[1], e.connect[0], e.connect[2], true),
          band("library", "light", [text("<h2>Find a group</h2>"), { elementType: "groups", answers: { showSearch: "true", showCategory: "true" } }]),
          events,
          close
        ]
      },
      {
        titleKey: "gather",
        url: "/gather",
        navKey: "gather",
        navIcon: "event",
        sections: [intro("Gather with us", "On the calendar", "Join us for worship or come along to a gathering during the week."), events, schedule, story]
      },
      {
        titleKey: "messages",
        url: "/messages",
        navKey: "sermons",
        navIcon: "play_circle",
        sections: [intro(e.messages, "Listen again", "Revisit a Sunday message or follow a series from the beginning."), { ...messages, elements: messages.elements.slice(1) }, close]
      }
    ]
  };
}

export const collections = editions.map(collection);

export function withCalendar(page: SiteTemplatePageDef, calendarId: string): SiteTemplatePageDef {
  if (!calendarId) return page;
  const sections = page.sections?.map(s => {
    if (typeof s === "string" || !String(s.section.answers?.cssClass).split(" ").includes("wc-events")) return s;
    return { ...s, elements: [text("<h2>Upcoming events</h2>"), { elementType: "calendar", answers: { calendarType: "curated", calendarId, display: "upcoming", layout: "grid", itemCount: 6 } }] };
  });
  return sections?.some((s, i) => s !== page.sections?.[i]) ? { ...page, sections } : page;
}
