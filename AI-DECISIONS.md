# AI decisions

This record describes decisions evident in the assignment conversation. The candidate can add their own rationale and any additional AI interactions before submission.

| Suggestion or decision | Observed outcome | Verification |
| --- | --- | --- |
| Use Node.js, TypeScript, Express, and PostgreSQL with a per-event row lock, unified reservations, and logical expiry. | The candidate said “sounds good” after the Phase 1 proposal and requested implementation slices. Later messages explicitly authorized implementation. | Real PostgreSQL tests exercise admission across processes, expiry while waiting for a lock, and application restart. |
| Build and review slices in order, with a 130-minute implementation estimate. | The candidate requested individual Markdown plans, then authorized Slice 1 and the remaining slices in separate turns. | [Slice plans](plans/) and session timestamps record the sequence. |
| Split the decision from the event lock and sample database time after acquiring the lock. | Implemented as part of the overall approved plan. | The expiry race test observes a waiting database transaction, expires the hold before releasing the lock, and expects `410`. |
| Use the original hold ID for retry-safe confirmation. | Implemented as part of the overall approved plan. | Concurrent confirmation and a retry past the old expiry return the same booking. SQL verifies one confirmed row. |
| Infer the quantity parameter type in the conditional insert. | The assistant changed the query after PostgreSQL rejected mixed integer and bigint inference. This was an implementation correction. | A full passing integration run followed the explicit integer cast. |

The conversation does not record a separate candidate rejection of a specific technical suggestion. See the [conversation export](ai-transcripts/codex-conversation.md) for the observed exchanges.
