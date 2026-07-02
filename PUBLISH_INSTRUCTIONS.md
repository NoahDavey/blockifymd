# Publishing blockifymd to npm

Everything below is what's left for a human to do — the code, tests, build
config, and package metadata are ready. Total time: ~5 minutes.

## Pre-flight (already done, for reference)

- ✅ `package.json` has `name`, `version 0.1.0`, `exports`, `types`, `files`, `license`, `publishConfig.access: public`
- ✅ `prepublishOnly` script runs lint + typecheck + tests + build automatically before any publish
- ✅ Package name `blockifymd` was unclaimed on the npm registry as of 2026-07-02
- ✅ `dist/` is gitignored but included in the published tarball via `files`

## Steps

### 1. Set repository metadata (optional but recommended)

If you push this repo to GitHub, add to `package.json`:

```json
"repository": { "type": "git", "url": "git+https://github.com/<you>/blockifymd.git" },
"homepage": "https://github.com/<you>/blockifymd#readme",
"bugs": "https://github.com/<you>/blockifymd/issues",
"author": "Noah Davey"
```

### 2. Log in to npm

```sh
npm login
```

Requires an npmjs.com account. If your account has 2FA set to
"Authorization and writes" you'll be prompted for an OTP at publish time.

### 3. Dry-run the publish

```sh
npm publish --dry-run
```

Check the file list: it should contain only `dist/`, `README.md`, `LICENSE`,
and `package.json`. If `dist/` is missing, run `bun run build` first
(`prepublishOnly` will also rebuild for the real publish).

### 4. Publish

```sh
npm publish
```

`prepublishOnly` will run lint, typecheck, the 118-test suite, and the build.
If any step fails the publish aborts.

### 5. Verify

```sh
npm view blockifymd
```

Then sanity-check installability in a scratch directory:

```sh
mkdir /tmp/blockify-check && cd /tmp/blockify-check
npm init -y && npm install blockifymd
node --input-type=module -e "import { markdownToBlocks } from 'blockifymd'; console.log(JSON.stringify(markdownToBlocks('# hi **there**')))"
```

## Recommended manual QA before announcing

Paste the output of a conversion into Slack's
[Block Kit Builder](https://app.slack.com/block-kit-builder) to eyeball
rendering, or post to a test channel:

```sh
node --input-type=module -e "
import { markdownToBlocks } from 'blockifymd';
console.log(JSON.stringify({ blocks: markdownToBlocks('# Test :tada:\n\n**bold** | \`code\`') }, null, 2));
"
```

Note: table blocks and header `level` are from the March 2026 Block Kit
update — verify your workspace has them rolled out; Block Kit Builder may lag
behind the API.

## Releasing future versions

1. Make changes, keep tests green
2. Bump: `npm version patch` (or `minor` / `major`) — creates the git tag
3. `npm publish`
4. `git push --follow-tags`
