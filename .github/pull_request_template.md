## What this changes

<!-- One or two sentences. Link the issue if there is one. -->

## How you tested it

<!-- Device / emulator and Android or iOS version, and what you tried. -->

## Checklist

- [ ] `npx tsc --noEmit`, `npx expo lint` and `npx jest` pass
- [ ] New logic has tests (pure logic lives in `src/core` or `src/engines`)
- [ ] No network code in `src/` (Sediment is offline by design)
- [ ] If it changes what the app stores or asks for: `src/legal/legal-documents.ts` updated and `npm run legal:generate` run
- [ ] A new entry added at the bottom of `docs/DEVLOG.md` (never edit old entries)
