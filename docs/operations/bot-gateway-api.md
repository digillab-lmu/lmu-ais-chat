# Bot gateway API

Server-to-server API for the bot gateway, an external account management that organizes students in course groups. The gateway reads the current month usage of its users and raises their monthly limit with vouchers. The routes live in `apps/chat-bot` because only the chat app has access to the app database (users, usage, vouchers).

## Configuration (`ais-chat-app`)

| Variable                            | Meaning                                                                                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BOT_GATEWAY_API_KEY`               | Long random secret, e.g. `openssl rand -hex 32`. Sent as `Authorization: Bearer <key>`, compared in constant time.                                                    |
| `BOT_GATEWAY_FEDERAL_STATE_ID`      | The only federal state the API serves. Users of other federal states get no data and no top-up.                                                                       |
| `BOT_GATEWAY_TOP_UP_AMOUNT_IN_CENT` | Amount in cents that one top-up adds to the current month: digits only, from 1 to 20000 (the bounds of admin-created vouchers). The gateway cannot choose the amount. |

While any of the three is empty or the amount is invalid, every route answers `404` without a body; the rest of the chat is not affected. An invalid amount is logged once per process as an error (`Bot gateway API is off: …`) on the first request to the API. The health check (`/api/healthz`) does not show it. `docker compose up -d ais-chat-app` applies a change; `restart` does not read `.env` again.

## `POST /api/v1/bot-gateway/usage`

Request: `{"userIds": ["<Keycloak sub>", …]}` with 1 to 500 UUIDs. The chat uses the Keycloak `sub` as `user_entity.id`.

Response `200`:

```json
{
  "periodStart": "2026-12-01T00:00:00.000Z",
  "periodEnd": "2026-12-31T23:59:59.999Z",
  "users": [
    { "userId": "…", "status": "ok", "usedInCent": 12.34, "limitInCent": 150, "bonusInCent": 50 },
    {
      "userId": "…",
      "status": "unknown_user",
      "usedInCent": 0,
      "limitInCent": null,
      "bonusInCent": 0
    },
    { "userId": "…", "status": "forbidden" }
  ]
}
```

- `ok`: computed like the chat itself (`getUsedBudgetInCentByUser`, `getMaxBudgetInCentByUser`), with one grouped query per table instead of one query per user. Learning scenario usage counts for every role, because students can own shared learning scenarios when their federal state enables teacher features. `limitInCent` is the price limit of the role plus `bonusInCent`, the sum of all vouchers that raise the current month (top-ups and codes the user redeemed).
- `unknown_user`: the user has never signed in to the chat, so there is no `user_entity` row and no usage yet.
- `forbidden`: the user belongs to another federal state.

## `POST /api/v1/bot-gateway/top-up`

Request:

```json
{
  "requestId": "<UUID chosen by the gateway per top-up>",
  "userId": "<Keycloak sub>",
  "createReason": "<group and person in the gateway>"
}
```

`createReason` has 1 to 500 characters. An `increaseAmount` in the body is ignored.

The top-up inserts a voucher that is already redeemed by the user: `increase_amount` from `BOT_GATEWAY_TOP_UP_AMOUNT_IN_CENT`, `duration_months` 1 (the calendar month of the top-up), `created_by` `bot-gateway`, `valid_until` and `redeemed_at` set to the database time of the top-up. The 16-character code (0-9, A-Z) is derived from `requestId`, and `voucher.code` is unique. A repeated request therefore returns the voucher of the first call and adds nothing, with the amount of the first call even if the configured amount has changed since. `voucher.increaseAmount` in the response is the amount that was added.

| Status | Body                                  | Meaning                                                              |
| ------ | ------------------------------------- | -------------------------------------------------------------------- |
| `201`  | `{"status": "applied", "voucher": …}` | Voucher added.                                                       |
| `200`  | `{"status": "already_applied", …}`    | Same `requestId` as an earlier top-up of this user.                  |
| `400`  | `{"error": "invalid_request"}`        | Body is not valid.                                                   |
| `401`  | `{"error": "unauthorized"}`           | Missing or wrong key.                                                |
| `403`  | `{"error": "forbidden"}`              | User belongs to another federal state.                               |
| `404`  | `{"error": "unknown_user"}`           | User has never signed in to the chat.                                |
| `409`  | `{"error": "code_conflict"}`          | The derived code belongs to another voucher (other user or creator). |
| `404`  | none                                  | API not configured, or invalid amount.                               |

Top-ups cannot be revoked in the admin app: `revokeVoucher` only revokes codes that are not redeemed yet. In the admin voucher list they appear with status redeemed and creator `bot-gateway`.

## Month boundaries

Usage sums use `getStartOfCurrentMonth`/`getEndOfCurrentMonth` in the time zone of the Node process, the voucher bonus uses `date_trunc('month', redeemed_at)` and `now()` in the time zone of the database session. Neither is configured, so both run in UTC: a month starts at 01:00 CET or 02:00 CEST. The API keeps this on purpose, so that it always reports what the chat enforces.

## Exposure

The routes are part of `ais-chat-app` and reachable wherever `/api` is reachable, like `/api/v1/admin/*`. If the gateway calls from a fixed address, restrict `/api/v1/bot-gateway/` in the reverse proxy.

## Tests

- Unit tests: `packages/shared/src/bot-gateway/*.test.ts`, `apps/chat-bot/src/utils/bot-gateway-auth.test.ts`, `apps/chat-bot/src/app/api/v1/bot-gateway/*/route.test.ts`.
- Reconciliation against the chat's own computation with a real database: `apps/chat-bot/e2e/tests/api/v1/bot-gateway/bot-gateway.api.test.ts` (project `api test`).
