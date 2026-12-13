# VIDYORA website enhancement plan

Baseline 13 December 2026, revision `2c52b7e`. This plan follows the 21-phase master brief. See [technical audit](VIDYORA_MASTER_TECHNICAL_AUDIT.md) and [implementation status](IMPLEMENTATION_STATUS.md).

1. P0 stabilizes the current storefront and checkout. Start with verifiable crawler, catalogue, media and defensive hardening defects. Keep product, category, collection and article URLs stable. Capture browser and database baselines before release.
2. P1 adds catalogue feeds and Google setup, then builds on the existing search, metadata, approvals and review paths. Final validation needs confirmed shipping and returns data and the appropriate provider accounts.
3. P2 extends the existing blog, collection presets and tools. Index editorial or campaign pages after the content and catalogue links are verified.
4. P3 extends the current AI, AR, visual search, gifting, bridal and video modules. Validate with consenting users and reviewed catalogue assets before expanding exposure.
5. P4 builds on the existing loyalty ledger, notification preferences and marketplace RBAC. Validate the order lifecycle before changing retention incentives or settlement workflows.

Each batch must record code and data changes, checks, external dependencies and rollout status. Run browser and order lifecycle QA against a disposable database and payment sandbox before any approved production release.

## Rollback

This batch uses application code and configuration only. Review the patch with `git diff`, including untracked additions listed by `git status --short`. Revert the batch as a unit if needed. If a later approved release needs rollback, use the previous application release and its deployment procedure. Preserve database, uploads and existing workspace changes.
