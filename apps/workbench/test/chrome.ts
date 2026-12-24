// The browser every check and proof here drives: the machine's own Chrome, so none is downloaded. It draws with the processor and not with
// the graphics chip, since another program can fill the chip, and a page then gets no new frame for seconds while the processor has room.
export const CHROME: { channel: string; args: string[] } = { channel: "chrome", args: ["--disable-gpu"] };
