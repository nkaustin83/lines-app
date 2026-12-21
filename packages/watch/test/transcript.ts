// Read the detail column independently, so art and labels on the left cannot
// interrupt wrapped instructions. Keep the header, list and shortcuts in the transcript.
export const said = (app: { screen(): string[] }) => {
  const text = app.screen();
  const boundary = text.find((l) => l.includes("│"))?.indexOf("│") ?? -1;
  if (boundary < 0) return text.join(" ").replace(/\s+/g, " ");
  const body = text.slice(1, -1);
  const columns = [...body.map((l) => l.slice(0, boundary)), ...body.map((l) => l.slice(boundary + 1))];
  return [text[0], ...columns, text.at(-1)].join(" ").replace(/\s+/g, " ");
};
