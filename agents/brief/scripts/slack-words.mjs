// Slack's marks as a web page draws them: *bold*, _italics_, either inside the other, and a new line. The Brief's cards
// use no others. As in Slack, a mark counts only at the edge of a word, so snake_case stays as it is written.
const marked = (mark) => `(?<![\\p{L}\\p{N}${mark}])[${mark}](?![\\s${mark}])(.+?)(?<![\\s${mark}])[${mark}](?![\\p{L}\\p{N}${mark}])`;
const MARKS = new RegExp(`${marked("*")}|${marked("_")}`, "gu");

/** The words of a Slack message, as HTML. They come with &, <, and > already escaped, as Slack needs them. */
export function drawWords(text) {
  const draw = (words) => words.replace(MARKS, (_, bold, italic) => (bold === undefined ? `<i>${draw(italic)}</i>` : `<b>${draw(bold)}</b>`));
  return draw(text).replace(/\n/g, "<br>");
}
