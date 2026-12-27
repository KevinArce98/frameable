# Contributing

Issues and pull requests are welcome. For a question, or an idea that you want to talk over first, open a [discussion](https://github.com/KevinArce98/frameable/discussions). To report a vulnerability, read the [security policy](SECURITY.md).

## Set up

You need Node.js 22.13, 24 or newer, and pnpm 12.

```bash
pnpm install
pnpm dev
```

`pnpm dev` starts the demo on the sources of the packages, so it shows your changes at once. Add `--host` to open it on a phone in the same network. `pnpm --filter example-react dev` and `pnpm --filter example-vue dev` start the small examples.

## Where things are

| Folder                           | What it has                                                                                  |
| -------------------------------- | -------------------------------------------------------------------------------------------- |
| `packages/core`                  | `frameable-core`: the math, in pure functions with no DOM                                    |
| `packages/interactions`          | Drags, keys, selection and viewport, shared by React and Vue. Private, and bundled into both |
| `packages/react`, `packages/vue` | `frameable` and `frameable-vue`: thin bindings on top of the other two                       |
| `compat`                         | The tests of the bindings with React 18.0 and Vue 3.3                                        |
| `examples/demo`                  | The live demo, and the tests that run in browsers                                            |
| `examples/react`, `examples/vue` | The smallest working example of each hook                                                    |
| `docs`                           | The API reference and the migration guide                                                    |

## How it is designed

- **The app owns the geometry.** A frame is plain data in its state. The library never reads the position or size of a frame from the DOM. It only measures the `Surface` and the elements around it.
- **An interaction is one transaction**, whether it comes from the pointer, the keyboard or code. Undo and sync are built on that.
- **Every update is computed from the start of the interaction**, not added to the one before, so rounding does not pile up.
- **There is at most one update per animation frame**, and only when something changed.
- **Math goes in `core` and events in `interactions`.** The bindings only have what needs React or Vue, and both have the same options.
- **Snapping is a function.** A new way to snap is a new snapper, not one more option.
- **A mouse is not enough.** A new interaction also has to work with touch and the keyboard, and `useAnnouncer` has to read it.
- **The packages depend on nothing** besides each other and your framework.

These do not fit, because other tools do them well or an app can add them on top:

- Drop zones, and lists that the page lays out.
- Drawing what is inside a frame.
- Saving and syncing. The transactions have what an app needs for both.
- Clipping, and editing paths.
- Springs, and physics other than `inertia`.

## Send a change

1. Start a branch from `develop`, and open the pull request against `develop`. GitHub proposes `main`, and a merge to `main` publishes the packages.
2. Add a test that fails without your change.
3. Change React and Vue together.
4. Document it in [`docs/api.md`](docs/api.md), and in [`docs/migration.md`](docs/migration.md) if it breaks something. The four READMEs share their structure, so change the same section in all of them.
5. Run the checks:

```bash
pnpm lint
pnpm format:check
pnpm typecheck
pnpm test:run
pnpm verify:docs
```

`pnpm verify:docs` compiles the examples of the documents, and fails when a public name or option is not in them. `pnpm format` and `pnpm lint:fix` correct what they can.

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org), because the release reads them. A `fix:` publishes a patch, a `feat:` a minor version and a breaking change (`feat!:`) a major one. Talk a breaking change over first: [what counts as one](docs/api.md#versions) is in the reference.

## Tests

| Command            | What it does                                                                                                                                    |
| ------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm test`        | Runs the unit tests and repeats them while you edit                                                                                             |
| `pnpm coverage`    | Runs them once, lists the lines that they miss and fails below a minimum                                                                        |
| `pnpm test:compat` | Runs the tests of the bindings with the oldest versions they support, React 18.0 and Vue 3.3                                                    |
| `pnpm test:e2e`    | Drives the demo and the examples in Chromium, Firefox and WebKit, and the demo on two phones. It also looks for accessibility problems with axe |
| `pnpm verify:dist` | Installs the packages the way an app does, after `pnpm build`, and checks that they load and have types                                         |
| `pnpm verify:size` | Compares the size of the packages with the one in the READMEs, after `pnpm build`                                                               |
| `pnpm bench`       | Times the math with up to 10,000 frames                                                                                                         |

Install the browsers once with `pnpm --filter demo exec playwright install`. Add `--project=chromium` to `pnpm test:e2e` to use only one.

The tests in [`packages/core/test/properties`](packages/core/test/properties) try random frames. When one fails, it prints the smallest frame that breaks it and the seed to repeat the run.

Fingers in a test are not real fingers. After a change to a drag, a hold, a pinch or the canvas, try it on a phone.

## Release

A merge to `main` publishes the three packages. If the release stops before it publishes all of them, run the Release workflow by hand with the tag of that version.

`pnpm brand` redraws the images in [`assets`](assets). It needs Google Chrome.
