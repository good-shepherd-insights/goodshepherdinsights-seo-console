/* eslint-disable max-lines -- question table for every card */
/**
 * The common questions "Analyze with SAM" offers for each card, keyed by the
 * card label passed to useAnalyzeWithSam. Labels built from a template
 * (`Site audit: ${title}`, `Keyword: ${keyword}`) match by prefix or suffix.
 * Each card has four; cards not listed get GENERIC.
 */
type SamQuestion = {
  /** Sent to SAM as the question, and shown as the menu item. */
  text: string;
  /** One line under it: what SAM will look at. */
  detail: string;
};

const q = (text: string, detail: string): SamQuestion => ({ text, detail });

const GENERIC: SamQuestion[] = [
  q("What stands out here?", "The most important things on this card"),
  q("What should I do first?", "One next step, and why it matters most"),
  q("Explain this card in plain words", "What each number means for your site"),
  q(
    "How does this compare to competitors?",
    "Uses your competitors from Project settings",
  ),
];

const SITE_HEALTH: SamQuestion[] = [
  q("What should I fix first?", "Orders the issues by their effect on traffic"),
  q(
    "Explain these issues in plain words",
    "What each issue means and why it matters",
  ),
  q(
    "Write the missing titles and descriptions",
    "Drafts for pages missing a title or meta description",
  ),
  q(
    "What changed since the last scan?",
    "Compares this audit with the one before",
  ),
];

const SITE_AUDIT_SECTION: SamQuestion[] = [
  q(
    "What should I fix first here?",
    "Orders this section’s problems by impact",
  ),
  q("Explain this in plain words", "What it means and why it matters"),
  q("How do I fix this?", "Step-by-step changes for your pages"),
  q(
    "Which pages are affected most?",
    "The pages with the most problems in this section",
  ),
];

const AUDIT_ISSUE: SamQuestion[] = [
  q(
    "Why does this issue matter?",
    "How it affects search engines and visitors",
  ),
  q("How do I fix it?", "Step-by-step changes for the affected pages"),
  q(
    "Which pages should I fix first?",
    "Orders the affected pages by traffic and importance",
  ),
  q(
    "Is this safe to ignore?",
    "When this issue does and doesn’t hurt rankings",
  ),
];

const KEYWORD_TABLE: SamQuestion[] = [
  q(
    "Which keywords should I focus on?",
    "Weighs clicks, impressions and position",
  ),
  q(
    "Which keywords are close to page one?",
    "Keywords where a small push moves you up",
  ),
  q("Which pages should I improve?", "The pages behind these keywords"),
  q("What content should I write next?", "Topics these searches point to"),
];

const STRIKING_DISTANCE: SamQuestion[] = [
  q(
    "Which keywords can I push into the top 10?",
    "Ranked by volume and how close they are",
  ),
  q(
    "What should I change on each page?",
    "Title, headings and content changes per keyword",
  ),
  q(
    "Which one is the quickest win?",
    "The keyword closest to page one with real demand",
  ),
  q(
    "Do any of these compete with each other?",
    "Pages from your site ranking for the same search",
  ),
];

const BACKLINK_TABLE: SamQuestion[] = [
  q("Which links could hurt me?", "Checks spam scores and suspicious domains"),
  q("Which links matter most?", "The strongest referring domains in this list"),
  q(
    "Who should I get links from next?",
    "Sites that link to competitors but not you",
  ),
  q(
    "Fix my broken backlinks",
    "Links that point to pages that no longer exist",
  ),
];

const LOST_BACKLINKS: SamQuestion[] = [
  q(
    "Which lost links are worth winning back?",
    "Ranks them by the strength of the linking site",
  ),
  q(
    "Why did I lose these links?",
    "Removed links, moved pages or broken targets",
  ),
  q(
    "Write outreach to get them back",
    "A short email for each worthwhile link",
  ),
  q(
    "Did losing them hurt my rankings?",
    "Compares the losses with your traffic",
  ),
];

const NEW_BACKLINKS: SamQuestion[] = [
  q(
    "Which new links are worth the most?",
    "The strongest new referring domains",
  ),
  q("Are any of these spam?", "Checks spam scores of the new links"),
  q(
    "Where are these links coming from?",
    "The pages and topics linking to you",
  ),
  q(
    "How can I get more links like these?",
    "Finds similar sites to reach out to",
  ),
];

const BACKLINKS_OVERVIEW: SamQuestion[] = [
  q("Which links could hurt me?", "Checks spam scores and suspicious domains"),
  q(
    "Who should I get links from next?",
    "Sites that link to competitors but not you",
  ),
  q(
    "Fix my broken backlinks",
    "Links that point to pages that no longer exist",
  ),
  q(
    "How do my links compare to competitors?",
    "Uses your competitors from Project settings",
  ),
];

const BUSINESS_CONTEXT: SamQuestion[] = [
  q(
    "What’s missing from my business profile?",
    "Gaps that make SAM’s advice less specific",
  ),
  q("Is this description accurate?", "Checks it against your website"),
  q(
    "Who are my real competitors?",
    "Sites that rank for the same searches as you",
  ),
  q("Suggest what to add here", "Drafts you can review before saving"),
];

const EXACT: Record<string, SamQuestion[]> = {
  // Dashboard
  "Site health": SITE_HEALTH,
  GSC: [
    q("Why did my clicks change?", "Compares this period with the one before"),
    q(
      "Which pages bring the most clicks?",
      "Your top pages from Search Console",
    ),
    q("Where am I losing clicks?", "Searches and pages that dropped"),
    q(
      "What should I do this week?",
      "One or two changes with the biggest payoff",
    ),
  ],
  "Google Search Console": [
    q("Why did my clicks change?", "Compares this period with the one before"),
    q(
      "Which pages bring the most clicks?",
      "Your top pages from Search Console",
    ),
    q("Where am I losing clicks?", "Searches and pages that dropped"),
    q(
      "What should I do this week?",
      "One or two changes with the biggest payoff",
    ),
  ],
  "Google Analytics": [
    q(
      "Where does my traffic come from?",
      "Organic, direct, referral and the rest",
    ),
    q("Which pages convert best?", "Pages with the most key events"),
    q("Why did my traffic change?", "Compares this period with the one before"),
    q("Which pages lose visitors?", "High traffic with low engagement"),
  ],
  "New keywords": KEYWORD_TABLE,
  "New keywords table": KEYWORD_TABLE,
  "Top keywords table": [
    q(
      "Which top keywords are at risk?",
      "Keywords whose position or clicks are slipping",
    ),
    q("Why do these keywords work?", "What the ranking pages do well"),
    q(
      "How do I get more clicks from them?",
      "Title and snippet changes for better click-through",
    ),
    q(
      "What related keywords should I target?",
      "Searches close to the ones you already win",
    ),
  ],
  "Striking distance table": STRIKING_DISTANCE,
  "New backlinks": NEW_BACKLINKS,
  "New backlinks table": NEW_BACKLINKS,
  "Lost backlinks table": LOST_BACKLINKS,
  "Active backlinks table": BACKLINK_TABLE,

  // Search performance
  Performance: [
    q("Why did my clicks change?", "Compares this period with the one before"),
    q("Is my click-through rate healthy?", "CTR against your average position"),
    q(
      "What’s driving my impressions?",
      "The searches and pages behind the trend",
    ),
    q(
      "What should I do this week?",
      "One or two changes with the biggest payoff",
    ),
  ],
  "Biggest changes": [
    q(
      "Why did these pages drop?",
      "Looks for causes behind the biggest losses",
    ),
    q("What made these pages grow?", "What the winners have in common"),
    q("Which drop should I fix first?", "Orders the losses by clicks lost"),
    q(
      "Is this seasonal or a real problem?",
      "Compares with the same time last year",
    ),
  ],
  "queries table": KEYWORD_TABLE,
  "pages table": [
    q(
      "Which pages should I improve first?",
      "High impressions with few clicks",
    ),
    q("Why is this page losing traffic?", "Compares its searches over time"),
    q(
      "Which pages compete with each other?",
      "Pages ranking for the same searches",
    ),
    q("What should I add to my best pages?", "Searches they almost rank for"),
  ],

  // Keywords
  "Keyword ideas": [
    q(
      "Which keywords should I target first?",
      "Balances volume, difficulty and intent",
    ),
    q("Which ones are easy wins?", "Low difficulty with real search demand"),
    q("Group these into topics", "Clusters you can cover with one page each"),
    q("Which match my business?", "Filters against your business profile"),
  ],
  "Keyword research, before a search": [
    q(
      "What keywords should I research?",
      "Ideas from your business profile and site",
    ),
    q(
      "Find keywords my competitors rank for",
      "Uses your competitors from Project settings",
    ),
    q(
      "What do my customers search for?",
      "Problems and questions people type into Google",
    ),
    q("Where should a new site start?", "Low-competition keywords to build on"),
  ],
  "Keyword research, no results": [
    q(
      "Why didn’t this search return anything?",
      "Checks spelling, location and wording",
    ),
    q("Suggest similar keywords to try", "Broader or more common versions"),
    q(
      "Is there demand for this topic at all?",
      "Looks for related searches with volume",
    ),
    q(
      "What would my competitors target instead?",
      "Uses your competitors from Project settings",
    ),
  ],
  "Saved keywords": [
    q(
      "Which saved keywords should I work on first?",
      "Balances volume, difficulty and your position",
    ),
    q("Group these into pages", "Which keywords one page can cover"),
    q(
      "Which ones do I already rank for?",
      "Matches them with your Search Console data",
    ),
    q(
      "Are any of these not worth it?",
      "Too hard, too small or the wrong intent",
    ),
  ],

  // Rank tracking
  Rankings: [
    q(
      "Which keywords are close to the top 3?",
      "Keywords sitting at positions 4–10",
    ),
    q("Why did some keywords drop?", "Looks for causes behind the losses"),
    q(
      "How do I move up for one keyword?",
      "Pick a keyword and SAM plans the changes",
    ),
    q(
      "How do I rank against competitors?",
      "Your positions next to your competitors",
    ),
  ],
  "Tracked Domains": [
    q(
      "Which domain needs attention?",
      "The biggest drops across your tracked domains",
    ),
    q("How are my rankings trending?", "Overall movement since the last check"),
    q("What should I track next?", "Keywords worth adding to your trackers"),
    q(
      "How do I compare to competitors?",
      "Your tracked positions next to theirs",
    ),
  ],

  // Local SEO
  "Local rank tracker": [
    q("Where in the area am I weakest?", "Grid points where you rank lowest"),
    q("Who beats me locally?", "The businesses ranking above you"),
    q(
      "How do I rank higher in the map pack?",
      "Profile, reviews and site changes",
    ),
    q("What changed since the last check?", "Compares with the previous scan"),
  ],
  "Tracked Businesses": [
    q("Which business needs attention?", "The biggest local drops"),
    q("How are my local rankings trending?", "Movement since the last checks"),
    q("What should I track next?", "Keywords and areas worth adding"),
    q(
      "How do I compare to local competitors?",
      "Your positions next to theirs",
    ),
  ],

  // Domain and backlinks
  "Domain overview": [
    q("What are this domain’s strengths?", "Its top keywords, pages and links"),
    q(
      "Where can I beat this domain?",
      "Keywords where it’s weak and you could rank",
    ),
    q(
      "Which of its pages get the most traffic?",
      "Its best pages and why they work",
    ),
    q(
      "How does it compare to my site?",
      "Traffic, keywords and links side by side",
    ),
  ],

  "Domain top keywords": [
    q(
      "Which of these keywords should I target?",
      "The ones your site could realistically win",
    ),
    q(
      "Where does this domain rank but I don’t?",
      "Keywords missing from your site",
    ),
    q("Group these into topics", "Clusters you can cover with one page each"),
    q("Which keywords bring it the most traffic?", "Its top traffic drivers"),
  ],
  "Domain top pages": [
    q("Why do these pages work?", "What its best pages do well"),
    q("Which pages should I build?", "Pages like these your site lacks"),
    q(
      "Which keywords does each page win?",
      "The searches behind its top pages",
    ),
    q("How do my pages compare?", "Your closest pages side by side"),
  ],

  // Site audit
  "Site audit report": SITE_HEALTH,
  "Audit results": SITE_HEALTH,
  "Site audit fixes": [
    q("Which fix should I do first?", "Orders the fixes by effect on traffic"),
    q("How do I make this fix?", "Step-by-step changes for your site"),
    q(
      "Write the missing titles and descriptions",
      "Drafts for pages missing them",
    ),
    q("Can any of these wait?", "Fixes with little effect on rankings"),
  ],
  "Site audit pages": [
    q(
      "Which pages have the worst problems?",
      "Pages with the most serious issues",
    ),
    q(
      "Which important pages need work?",
      "Your key pages and what’s wrong with them",
    ),
    q("Are any pages hidden from Google?", "Noindex, blocked or broken pages"),
    q("Which pages are too thin?", "Pages with little content"),
  ],
  "Audit history": [
    q("Is my site getting healthier?", "Issue counts across your audits"),
    q("What changed since the last audit?", "New and fixed issues"),
    q("Which problems keep coming back?", "Issues that appear in every audit"),
    q("When should I audit again?", "Based on how often your site changes"),
  ],
  "Lighthouse issues": [
    q("What slows my pages down most?", "The heaviest problems by time lost"),
    q("How do I fix the top issue?", "Step-by-step changes for your site"),
    q("Is mobile or desktop worse?", "Compares the two scores"),
    q("Which fixes are quick wins?", "Small changes with a big speed gain"),
  ],

  // AI search and visibility
  "Prompt tracking": [
    q(
      "Where am I missing from AI answers?",
      "Prompts where your brand doesn’t appear",
    ),
    q(
      "Who do AI answers mention instead?",
      "Competitors cited in your prompts",
    ),
    q("How do I get mentioned more?", "Content and sources AI tools cite"),
    q(
      "Which prompts should I track next?",
      "Questions your customers ask AI tools",
    ),
  ],
  "Visibility over time": [
    q("Why did my visibility change?", "Looks for causes behind the trend"),
    q("Which AI tool mentions me most?", "Compares your visibility by model"),
    q("Am I gaining on competitors?", "Your trend next to theirs"),
    q("What should I do to grow it?", "Changes with the biggest likely effect"),
  ],
  "Prompt answers": [
    q("What do AI answers say about me?", "How your brand is described"),
    q("Which sources do they cite?", "The pages AI tools rely on"),
    q(
      "Why am I not mentioned?",
      "What the mentioned brands have that you don’t",
    ),
    q(
      "Is anything said about me wrong?",
      "Checks answers against your business profile",
    ),
  ],
  "Relevant keywords": [
    q(
      "Which keywords should I turn into prompts?",
      "Searches likely to be asked of AI tools",
    ),
    q(
      "Which ones match my business best?",
      "Filters against your business profile",
    ),
    q("Group these into topics", "Clusters you can cover with one page each"),
    q("What content would AI tools cite?", "Page ideas for these keywords"),
  ],
  "Brand lookup citations": [
    q("Which sources mention my brand?", "The sites AI answers rely on"),
    q(
      "Where should I get mentioned next?",
      "Sources that cite competitors but not you",
    ),
    q(
      "Is my brand described correctly?",
      "Checks answers against your business profile",
    ),
    q("Which citations matter most?", "The sources cited most often"),
  ],
  "Brand Lookup": [
    q("How do AI tools describe my brand?", "A summary of what they say"),
    q("Who do they mention alongside me?", "Competitors in the same answers"),
    q(
      "Where should I get mentioned next?",
      "Sources that cite competitors but not you",
    ),
    q(
      "Is anything said about me wrong?",
      "Checks answers against your business profile",
    ),
  ],
  "Prompt Explorer": [
    q("Which prompts should I track?", "Questions your customers ask AI tools"),
    q(
      "Where am I missing from AI answers?",
      "Prompts where your brand doesn’t appear",
    ),
    q("Who wins these prompts?", "The brands AI answers mention most"),
    q("What content would get me cited?", "Page ideas for these prompts"),
  ],

  // Action plan
  Reports: [
    q(
      "Make a report for this month",
      "Saves a report of this month’s results to this page",
    ),
    q(
      "Save my latest site audit as a report",
      "The Site audit report, from the audit already run",
    ),
    q("Update my action plan", "Builds the plan again from your latest data"),
    q("Make a report template", "A reusable brief SAM saves for your reports"),
  ],
  "Report templates": [
    q("Make a report template", "A reusable brief from what you describe"),
    q(
      "Make a template from my last report",
      "Turns your newest report into a reusable brief",
    ),
    q(
      "Make a report from a template",
      "Saves a report that follows one of your templates",
    ),
    q("Improve my templates", "Clearer sections, audience and tone"),
  ],
  "Your action plan": [
    q("What should I do next?", "The next step and how to start it"),
    q("Do the next step for me", "What SAM can draft or check now"),
    q("Is the plan working?", "Your results since the plan was made"),
    q("Explain the plan in plain words", "What each step is for"),
  ],
  "Action plan goal": [
    q("Is this the right goal for me?", "Checks it against your results"),
    q("What would change the plan most?", "The answers that matter most"),
    q("Explain the plan in plain words", "What each step is for"),
    q("How long until I see results?", "What to expect, step by step"),
  ],
  "Action plan: where you stand": [
    q("Where is the most room to grow?", "The biggest opportunity first"),
    q("Explain these numbers", "What each row means for your business"),
    q("What are the quickest wins?", "Changes that pay off soonest"),
    q("What should I check again?", "Tools whose results are old"),
  ],
  "Action plan: what can wait": [
    q("Should any of these come first?", "Checks them against the steps"),
    q("Which is quickest to do?", "The one that takes the least time"),
    q("Explain why these can wait", "What each one would change"),
    q("Can SAM do any of these for me?", "What SAM can draft or check"),
  ],

  // Project context
  "Business context": BUSINESS_CONTEXT,
  "Custom sections": BUSINESS_CONTEXT,
  Competitors: [
    q(
      "Are these my real competitors?",
      "Sites that rank for the same searches as you",
    ),
    q("Who else should I add?", "Competitors found in your search results"),
    q("Where do they beat me?", "Keywords and links they have that you don’t"),
    q("What can I learn from them?", "What their best pages do well"),
  ],
  "Key pages": [
    q("Are these my most important pages?", "Checks traffic and conversions"),
    q("How are these pages doing?", "Clicks, positions and issues for each"),
    q("Which key page needs work first?", "The one with the most to gain"),
    q(
      "Which pages should I add?",
      "Pages that bring traffic but aren’t listed",
    ),
  ],
  "Research log": [
    q("Summarize what I’ve researched", "The main findings so far"),
    q("What should I research next?", "Gaps in what you’ve looked at"),
    q("What did I decide last time?", "Decisions and follow-ups from the log"),
    q("Turn this into a plan", "Next steps from your research"),
  ],
};

/** Template labels: `Site audit: Speed`, `Keyword: running shoes`. */
const PREFIXES: [string, SamQuestion[]][] = [
  [
    "Action plan step ",
    [
      q("Walk me through this step", "Exactly what to do, in order"),
      q("Do this step for me", "What SAM can draft or check now"),
      q("Why is this step here?", "The results behind it"),
      q("How will I know it worked?", "What to watch on your dashboard"),
    ],
  ],
  ["Site audit: ", SITE_AUDIT_SECTION],
  ["Backlinks overview: ", BACKLINKS_OVERVIEW],
  ["Backlinks table for ", BACKLINK_TABLE],
  [
    "Referring Domains table for ",
    [
      q("Which domains matter most?", "The strongest sites linking to you"),
      q("Which domains could hurt me?", "Checks spam scores"),
      q(
        "Who should I get links from next?",
        "Sites that link to competitors but not you",
      ),
      q(
        "How do my domains compare to competitors?",
        "Uses your competitors from Project settings",
      ),
    ],
  ],
  [
    "Top Pages table for ",
    [
      q(
        "Why do these pages attract links?",
        "What the most-linked pages have in common",
      ),
      q(
        "Which pages should I build links to?",
        "Important pages with few links",
      ),
      q(
        "Fix my broken backlinks",
        "Links that point to pages that no longer exist",
      ),
      q(
        "What content would earn more links?",
        "Ideas based on your best pages",
      ),
    ],
  ],
  [
    "Keyword: ",
    [
      q(
        "Can I rank for this keyword?",
        "Difficulty against your site’s strength",
      ),
      q(
        "What does Google want for this search?",
        "The intent behind the top results",
      ),
      q("Which page should target it?", "An existing page, or a new one"),
      q("Find related keywords", "Searches to cover on the same page"),
    ],
  ],
  [
    "Search results",
    [
      q(
        "What do the top results have in common?",
        "Content type, length and angle",
      ),
      q("Can I beat these results?", "Their strength against your site"),
      q(
        "What would a winning page include?",
        "An outline based on the top results",
      ),
      q("Which results are weakest?", "Pages you could outrank"),
    ],
  ],
];

const SUFFIXES: [string, SamQuestion[]][] = [[" issue", AUDIT_ISSUE]];

export function samCardQuestions(card: string): SamQuestion[] {
  return (
    EXACT[card] ??
    PREFIXES.find(([prefix]) => card.startsWith(prefix))?.[1] ??
    SUFFIXES.find(([suffix]) => card.endsWith(suffix))?.[1] ??
    GENERIC
  );
}
