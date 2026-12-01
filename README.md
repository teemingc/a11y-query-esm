# a11y-query-esm

Generates ESM builds of [`aria-query`](https://github.com/A11yance/aria-query) and
[`axobject-query`](https://github.com/A11yance/axobject-query) with JSDoc types, straight from
their upstream repositories.

Upstream publishes Flow source compiled to CommonJS by Babel. Bundlers cannot tree-shake that,
so anything importing either package carries roughly 300 KB of data whether it is used or not.
The packages generated here are plain JavaScript modules with no build step and
`"sideEffects": false`, so unused maps are dropped. The data and the public API are unchanged.

## Usage

```sh
pnpm install
node sync.js            # regenerate packages/ from the commits pinned in upstream.json
node sync.js --latest   # move the pins to upstream's default branches, then regenerate
```

The generated packages are committed under `packages/`. Do not edit them by hand: change
`sync.js` or `overlay/` and regenerate.

## How it works

Each upstream file falls into one of three groups.

| Group | Files | What happens |
| --- | --- | --- |
| Data | everything under `src/etc/`, and the arrays in `ariaPropsMap.js`, `domMap.js` and `AXObjectsMap.js` | converted mechanically: the Flow annotation becomes a JSDoc `@type` and imports get a `.js` extension |
| Types | `flow/*.js` | converted mechanically to `src/types.d.ts`, with `overlay/<package>/types.extra.d.ts` appended |
| Logic | the map modules, `index.js` and `util/` | replaced by the hand-written files in `overlay/<package>/` |

After generating, the script type-checks both packages with `tsc` and loads them to check that
every map is populated and consistent.

## Keeping the overlay honest

The files in `overlay/` are hand-written ports of upstream logic, so they cannot follow upstream
automatically. To stop them going stale without anyone noticing, `upstream.json` records a hash
of every piece of upstream logic the overlay replaces, taken when the port was made.

`sync.js` refuses to write anything if:

- upstream changed a file that the overlay replaces
- upstream added a file that is neither data nor covered by the overlay
- upstream removed a file that the overlay replaces
- a data file contains anything other than literals, imports of other data and a default export

When that happens, port the upstream change to `overlay/`, then run `node sync.js --accept` to
record the new upstream version. `--accept` is the only way the recorded hashes change, so it
should only be run after reading the upstream diff.

The last check also means upstream code is never executed unverified: files are read as text,
and the generated data files are only imported once they are known to contain nothing but data.

## Verification

The overlay was first ported against `aria-query@5.3.1` and `axobject-query@4.1.0`, where every
exported map was compared with the published npm packages and found identical.

Not ported: upstream's test suites and the scripts under `scripts/`.

## License

The generated packages are derived from the upstream projects and keep their Apache-2.0
license, a copy of which is written into each package.
