// Shared by the popup and the content script.

// The question behind the watch-value bar. Each "Label: Best/.../Worst - ..." line
// becomes a rating on the bar, colored from green (first option) to red (last).
// {valued} is replaced with what you find valuable; a line holding it is left out
// when you haven't said.
const DEFAULT_VERDICT_PROMPT = `Judge this video against its title's promise, for someone deciding whether to watch. Reply only with these lines, under 15 words after each dash:
Clickbait: No/Somewhat/Yes - why
Delivers on title: High/Medium/Low - what it delivers
Watch value: High/Medium/Low - who it's for
For me: Yes/Maybe/No - given I value: {valued}`;

const DEFAULT_SETTINGS = {
  enabled: true,
  // Muted plays are usually hover previews on the home/search pages.
  countMuted: false,
  // Plays in a tab you aren't looking at, e.g. the next playlist item.
  countBackground: false,
  // Show YouTube's "Summarize the video" answer for each video you start watching.
  autoSummarize: true,
  // A player button that loads what each chapter covers, shown under each chapter
  // title in the timeline tooltip.
  chapterSummaries: true,
  // Under the title: is the video clickbait, does it deliver on its title, is it
  // worth watching, and (if valuedVideos says what you value) is it for you.
  verdictBar: true,
  // Your own words on the videos you find worth your time. Empty: no "For me".
  valuedVideos: "",
  // The bar's question, as you've edited it. Empty: DEFAULT_VERDICT_PROMPT.
  verdictPrompt: "",
  // A button beside Subscribe that shows the video's thumbnail.
  thumbnailButton: true,
};
