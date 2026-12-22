# Third-party notices

Lines is under the MIT License, in [LICENSE](LICENSE). This file names work by others that is kept in this repository, with its own copyright and license. The packages Lines installs carry theirs with them.

## Track outlines, from the f1-circuits dataset

- **Where:** `apps/workbench/src/ruleset/lap-tracks.json`, 16 outlines, drawn to one size, and the same file in `packages/watch/src/copied`, for the race in the terminal. The workbench's own page carries this notice too, in `apps/workbench/public/third-party-notices.txt`.
- **From:** https://github.com/bacinger/f1-circuits
- **License:** MIT, word for word from its LICENSE.md:

```
Copyright (c) 2019-2025 Tomislav Bacinger

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Lines Grid Mono, a font made from Cascadia Mono

- **Where:** `packages/watch/fonts`, in Regular and Bold, with the license beside them in `OFL.txt`. Each file is held to its hash in `packages/watch/fonts/SHA256SUMS.txt`, so it is only ever copied, never re-saved.
- **From:** Cascadia Mono 2407.24, by Microsoft, https://github.com/microsoft/cascadia-code/releases/tag/v2407.24. The letters are Cascadia's own outlines. The braille dots and the squares are redrawn on an even grid, so at the sizes the README names a race's rows meet with no dark band between them.
- **License:** the SIL Open Font License 1.1, in `packages/watch/fonts/OFL.txt`, word for word. It names "Cascadia Code" as a Reserved Font Name, which this font does not use. The MIT License does not cover it.

## The terminal framework behind `lines watch`

Nothing of it is kept in this repository: an install brings it, with its own license in its folder.

- **What:** `tui`, version 0.5.3, from https://github.com/vercel-labs/tui, under the Apache License 2.0. `packages/watch` draws with it.
- **What is left out:** `scriptc`, the compiler it names. It is needed only to make a program of an app, and nothing in Lines does that, so `pnpm-workspace.yaml` leaves it out and no install fetches it.
