@AGENTS.md

# Sediment — project rules

- Sediment is an offline-only idea vault for musicians. Product plan: `docs/planning/PRODUCT_PLAN.md` (written under the earlier working name "Undertow"; the product is now called **Sediment**).
- Follow `docs/CONVENTIONS.md` for naming, units, layers and comments.
- **`docs/DEVLOG.md` is append-only.** After every piece of work, add a new dated entry at the bottom describing what was done, why, and what is next. Never delete or rewrite earlier entries; corrections go in a new entry.
- Build in modules: skeleton first, then iterate. Each iteration ends with typecheck + tests passing and a DEVLOG entry.
- No network code in `src/` (see conventions §5).
