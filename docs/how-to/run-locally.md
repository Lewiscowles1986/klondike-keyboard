# Run the project locally

You need Node 22.12 or later, or Node 24 or later.

## Install and start

```bash
npm ci
npm run dev
```

Open the URL Vite prints. The dev server reloads as you edit.

## Run the checks

```bash
npm test          # unit tests
npm run lint      # types and lint
npm run build     # type-check and production build
```

The end-to-end suite is separate; see [run the test suites](run-the-tests.md).

## Serve a production build

```bash
npm run build
npm run start
```

`npm run start` serves the built site at `/klondike-keyboard/` on port 4173, which is the same subpath the deployed site uses. Use this when you are testing something that only exists in a build, such as the service worker.

Every command is listed in the [command reference](../reference/commands.md).
