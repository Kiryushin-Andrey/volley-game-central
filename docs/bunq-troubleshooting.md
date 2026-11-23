# Diagnosing bunq failures

The backend writes bunq failures as single-line JSON with `event: "bunq.error"`.
After deploying the logging change, reproduce the failure and inspect recent logs:

```sh
docker compose -f docker-compose.prod.yml logs --since 30m --timestamps volleybot | rg 'bunq\.error'
```

Use the fields to identify the failing step:

- `operation`, `method`, and `path`: whether the failure occurred during installation,
  device registration, session creation, user lookup, or a payment request.
- `status` and `bunqErrors`: HTTP status and bunq's English/translated explanations.
- `requestId` and `responseId`: IDs supplied with the request or returned by bunq;
  useful when contacting bunq support. These are omitted if unavailable.
- `userId`, `gameId`, and `paymentRequestId`: Volleybot context where available.
- `hasResponse` and `code`: distinguish HTTP rejections from connection failures.

An empty `bunqErrors` array means the response did not contain recognised bunq
error descriptions. It does not establish that the API key expired. A
`refreshSessionAfterUnauthorized` entry records the original 401 before Volleybot
attempts recovery; it does not necessarily mean the operation ultimately failed.

Logs exclude request payloads, authentication/signature headers, raw Axios errors,
and arbitrary response fields. Known request credentials echoed in error messages
are redacted. Endpoint URLs exclude query strings and URL credentials. Do not
replace these logs with a dump of `error`, `error.config`, or the request body.

The admin UI continues to show its existing error message; the diagnostic detail
is in the backend logs. This change does not alter token renewal or retry behaviour.

Older versions logged the API key in the `Creating session with:` entry's
`dataToSign` field. Do not share that entry or unfiltered historical logs.
