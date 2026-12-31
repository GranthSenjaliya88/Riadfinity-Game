# Advertising handoff

## Current build

No provider, tracking code, consent cookie, reward handler or publisher ID is installed. Nothing triggers an ad request. No client setting, query parameter or environment flag turns on advertising. The privacy page describes the local save and the optional mail draft. No advertising data is collected, so the game presents no advertising consent prompt.

`src/placements.js` is a pure eligibility check. Its return values are placement names only. It cannot display an ad, count an impression, record a click, resume a car or change a wallet. Tests exercise placement eligibility only.

| Surface | Prepared space or action |
| --- | --- |
| Home, modes, records, about | Banner below main content, up to 728 × 90. Only request a format fitting the measured width. |
| Same pages on screens at least 1400 CSS pixels wide | Separate 300 × 600 sidebar. Never request a hidden unit. |
| Completed Infinite, Night or Storm journey | Optional interstitial after results and before the next journey. |
| Same crash screen | Optional player-initiated continue or double earned journey coins. No doubling for zero coins. |
| Active, paused or loading game, Daily Challenge, Relax Mode, other pages | No placements. |

The layout allocates space only when eligible. The current site always supplies the default denied state. The driving bundle has no ad provider or display path.

## Requirements for a future integration

1. Obtain publisher approval, approved domains, placement IDs, SDK configuration and applicable permission for all game assets. Review the chosen services, audiences and territories. Document recipients, purposes, retention, transfers, user choices and contact before enabling them.
2. Implement the provider's approved consent flow. Start denied, let users decline or withdraw as easily as accepting, check current eligibility on each request and tear down pending requests and units on withdrawal. Keep the game usable after refusal. Never initialize tracking while the answer is pending.
3. Bind the decision to trusted application state. Use a new journey identifier for each run and invalidate pending requests on retry, resume, page change or loss of consent. Show results first. Use frequency limits and a short timeout. A failed or skipped ad must never delay a drive. Never overlap ads with controls, request hidden ads or generate clicks or impressions.
4. A reward needs an authoritative journey ledger and a provider with server-side verification. Keep all signing keys on the server. Validate the provider proof, placement, player, expiration, journey, amount and unique transaction. Consume each transaction once, atomically. Reconcile delayed and repeated notifications. Never trust browser events, local coins or a success URL.
5. Require an explicit choice of one reward per eligible journey. A continue needs a safe re-entry lane and checkpoint. Doubling credits only the original earned amount once, since normal checkpoints already credit coins. Do not claim either option until the server and game can enforce it.
6. Confirm policy and consent behavior with the approved test environment before enabling real inventory. Verify that denial, network failure, late completion and repeated restarts preserve progress without interrupting play.
