# Publishing blockifymd

Everything below is what's left for a human to do — the code, tests, build
config, and package metadata are ready. Two registries: npm (TypeScript) and
PyPI (Python). ~5 minutes each.

---

# Part 1: npm (TypeScript package)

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

From the `typescript/` directory:

```sh
cd typescript
npm publish --dry-run
```

Check the file list: it should contain only `dist/`, `README.md`, `LICENSE`,
and `package.json`. If `dist/` is missing, run `bun run build` first
(`prepublishOnly` will also rebuild for the real publish).

### 4. Publish

```sh
npm publish   # still in typescript/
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

---

# Part 2: PyPI (Python package)

The Python port lives in `python/` and publishes as `blockifymd` on PyPI.

## Pre-flight (already done, for reference)

- ✅ `python/pyproject.toml` has full metadata; wheel + sdist build cleanly via `uv build`
- ✅ 89 tests green including shared-fixture conformance and a 100-document differential test against the TS implementation
- ✅ Wheel smoke-tested in a clean venv

## Steps

### 1. Check the name is still free

```sh
pip index versions blockifymd || echo "name free"
```

(Unverified on PyPI as of 2026-07-02 — npm was checked, PyPI wasn't.)

### 2. Get a PyPI API token

Create an account at pypi.org if needed, then Account Settings → API tokens →
"Add API token". Scope it to the project after first upload.

### 3. Final gate + build

```sh
cd python
uv run ruff check . && uv run pytest && uv build
```

Note: the differential test requires `bun` on PATH; it auto-skips elsewhere,
so run it on this machine (where bun exists) for the full guarantee.

### 4. Upload

```sh
uv publish --token pypi-XXXX
```

(or `twine upload dist/*` if you prefer twine)

### 5. Verify

```sh
mkdir /tmp/blockify-py-check && cd /tmp/blockify-py-check
uv venv && uv pip install blockifymd
uv run python -c "from blockifymd import markdown_to_blocks; print(markdown_to_blocks('# hi **there**'))"
```

---

# Releasing future versions (both packages)

Keep versions in lockstep — same converter behavior, same version number in
`typescript/package.json` and `python/pyproject.toml`:

1. Make changes in TS first; if behavior changed, regenerate fixtures (`cd typescript && bun scripts/generate-fixtures.ts`) and review the diff
2. Make the Python suite pass again (`cd python && uv run pytest`)
3. Bump both version fields; `npm version` (in `typescript/`) creates the git tag
4. `cd typescript && npm publish`, then `cd python && uv build && uv publish`
5. `git push --follow-tags`
