<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

- Keep procurement rules in browser-safe pure modules and test manual amount boundaries; screens must not duplicate approval guards.
- Preserve existing request JSON and append audit entries; database triggers and revision compare-and-set protect submitted dossiers and concurrent decisions.
- Persist the policy snapshot with each request so later settings edits do not silently change its required approvals.
- Store document contents and stage-specific dossier fields with the existing request JSON to preserve its current access model without adding a separate authentication system.
- Financial authority assignments are operational configuration, not security roles; the existing selectable-persona mode is not production authentication.
- Keep the public Suivi demo flag in Vite environment configuration, not project secrets, because the VITE_ prefix is reserved and the flag is consumed by the browser.
- Keep planned Suivi account assignments private and activate them only against a confirmed authenticated email; persist effective roles separately and enforce all access in database policies/functions.
- Keep per-animal feed aggregation in a private database helper shared by livestock indicators and synthesis; indexed membership queries avoid expanding every ration for each animal.
- Production uses the existing database functions for hierarchical targets and idempotent entries; keep registry-derived cattle totals out of manual production input to prevent double counting.
