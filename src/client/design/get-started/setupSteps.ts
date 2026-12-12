import type {
  DashboardSetupStepId,
  OverviewCardId,
} from "@/types/schemas/dashboard";

/** The Overview cards Get started fills, in the order its progress bar shows them. */
export const SETUP_CARDS: { id: OverviewCardId; label: string }[] = [
  { id: "gsc", label: "Search Console" },
  { id: "newQueries", label: "New keywords" },
  { id: "audit", label: "Site health" },
  { id: "ga4", label: "Google Analytics" },
  { id: "keywordResearch", label: "Keyword research" },
  { id: "savedKeywords", label: "Saved keywords" },
  { id: "rankTracking", label: "Rank tracking" },
  { id: "localSeo", label: "Local SEO" },
  { id: "backlinks", label: "Backlinks" },
  { id: "domainOverview", label: "Domain overview" },
  { id: "competitors", label: "Competitors" },
];

const cardLabel = (id: OverviewCardId) =>
  SETUP_CARDS.find((card) => card.id === id)?.label ?? id;

type SetupStep = {
  id: DashboardSetupStepId;
  title: string;
  /** Under the title in the step list. */
  short: string;
  /** The step list's heading; steps done in onboarding move under "Done during onboarding". */
  group: string;
  /** "What you get". */
  get: string;
  /** "Why it matters". */
  why: string;
  /** Ends the dashboard panel's "Next, …" sentence. */
  nudge: string;
  /** The Overview cards the step fills; none for the website, business and agent. */
  cards: OverviewCardId[];
};

/** In the order they are asked. */
export const SETUP_STEPS: SetupStep[] = [
  {
    id: "website",
    title: "Your website",
    short: "The site this dashboard is about",
    group: "About your business",
    get: "Every card on your dashboard reads from this site.",
    why: "Search Console, the site scan and your rankings all need to know which site is yours.",
    nudge: "add your website so every card knows which site to read.",
    cards: [],
  },
  {
    id: "business",
    title: "Your business and competitors",
    short: "What you sell and who you compete with",
    group: "About your business",
    get: "A short description of what you sell, and the sites you compete with. They show on your Competitors card.",
    why: "Knowing who you compete with lets you compare your site with theirs on the Competitors page.",
    nudge: "tell us what you sell and who you compete with.",
    cards: [],
  },
  {
    id: "gsc",
    title: "Connect Search Console",
    short: "See which Google searches find you",
    group: "Connect Google",
    get: "The Google searches that show your site, how often people click, and the searches that are new this week.",
    why: "It is Google's own data about your site, so it is the most accurate picture of how people find you.",
    nudge:
      "connect Search Console to see which Google searches find your site.",
    cards: ["gsc", "newQueries"],
  },
  {
    id: "ga4",
    title: "Connect Google Analytics",
    short: "See what visitors do on your site",
    group: "Connect Google",
    get: "How many people reached your site from Google each week, and how many of them went on to call, book or buy.",
    why: "Search Console shows who sees you on Google. Analytics shows what they do once they arrive, so you can tell which pages bring in customers.",
    nudge:
      "connect Google Analytics to see how many people reach your site from Google and what they do there.",
    cards: ["ga4"],
  },
  {
    id: "audit",
    title: "Scan your site",
    short: "Find broken links and missing titles",
    group: "Run your first checks",
    get: "A list of broken links, missing titles and other problems on your pages, and a Site health card on your dashboard.",
    why: "Problems like these can keep a page out of Google's results or push it down.",
    nudge: "scan your site for broken links and missing titles.",
    cards: ["audit"],
  },
  {
    id: "keywords",
    title: "Research keywords",
    short: "Find what local customers search for",
    group: "Run your first checks",
    get: "How often people search for a keyword and the ones related to it, how hard each is to rank for, and a list of the ones you save.",
    why: "Knowing what people search for tells you which pages to write and which words to use on them.",
    nudge: "research keywords to see what people search for.",
    cards: ["keywordResearch", "savedKeywords"],
  },
  {
    id: "rank_tracking",
    title: "Track your rankings",
    short: "Watch where you show up on Google",
    group: "Run your first checks",
    get: "Your position on Google for each keyword you track, and how it changes over time.",
    why: "It shows whether the changes you make to your site are working.",
    nudge: "start tracking where your site ranks on Google.",
    cards: ["rankTracking"],
  },
  {
    id: "local_seo",
    title: "Track your business on Google Maps",
    short: "See where you show up nearby",
    group: "Run your first checks",
    get: "Where your business shows up on Google Maps for searches across the area you serve.",
    why: "Many local searches show the map above the websites, so that is where nearby customers pick.",
    nudge: "track where your business shows up on Google Maps.",
    cards: ["localSeo"],
  },
  {
    id: "backlinks",
    title: "Check your backlinks",
    short: "See which sites link to you",
    group: "Run your first checks",
    get: "The sites that link to yours, and the links you gained and lost.",
    why: "Links from other sites are one of the ways Google judges how much to trust yours.",
    nudge: "check which sites link to yours.",
    cards: ["backlinks"],
  },
  {
    id: "competitors",
    title: "Look at your competitors",
    short: "Compare your site with theirs",
    group: "Run your first checks",
    get: "A competitor's visits, keywords and backlinks, side by side with yours.",
    why: "Seeing where they are ahead shows you what to work on next.",
    nudge: "look up a competitor and compare their site with yours.",
    cards: ["domainOverview", "competitors"],
  },
  {
    id: "agent",
    title: "Connect your AI agent",
    short: "Optional: ask Claude about your data",
    group: "Optional",
    get: "Ask Claude, ChatGPT or another AI agent about your SEO data, and let it look things up for you.",
    why: "You can work with your data in the chat you already use.",
    nudge:
      "connect your AI agent to work with your data from Claude or ChatGPT.",
    cards: [],
  },
];

/** "Turns on your Search Console and New keywords cards". */
export function turnsOnLine(step: SetupStep) {
  const labels = step.cards.map(cardLabel);
  if (labels.length === 0) return null;
  const list =
    labels.length === 1
      ? labels[0]
      : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  return `Turns on your ${list} card${labels.length === 1 ? "" : "s"}`;
}
