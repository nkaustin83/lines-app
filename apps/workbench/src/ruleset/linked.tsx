/** Words, with GitHub's addresses in them as links. Only Lines' own server puts one there. */
export const linked = (words: string) => words.split(/(https:\/\/github\.com\/[\w./#-]*[\w/])/).map((w, i) => (i % 2 ? <a key={w} href={w} className="underline" target="_blank" rel="noreferrer">{w}</a> : w));
