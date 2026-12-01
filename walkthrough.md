# Security Summary

**Reviewed Files**: 38
**Issues Resolved**: 6

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| IPv4-Mapped IPv6 URL Validation | `server/utils/security.ts` | 71 | Node's URL parser normalizes `::ffff:127.0.0.1` to hex format (`::ffff:7f00:1`), bypassing the dotted-IPv4 check inside `isPrivateOrReservedIp`. | High | Fixed | Stripped IPv6 brackets prior to `net.isIP`, decoded hexadecimal `::ffff:xxxx:yyyy` pairs back to IPv4 octets, blocked NAT64/6to4 prefixes, and failed closed on unrecognized mappings. |
| Verified Email Auth Gate | `server/middleware/auth.ts` | 80 | Server auth middleware only rejected tokens when `email` existed and `email_verified === false`, potentially allowing non-email tokens without verified email. | Medium | Fixed | Changed the check to strictly require `decoded.email_verified === true` on all authenticated API requests. |
| CORS Origin Allowlist | `server.ts` | 146 | CORS middleware accepted any third-party `*.run.app` origin rather than limiting origins to configured hosts. | Medium | Fixed | Restricted CORS to `http://localhost:3000`, `http://127.0.0.1:3000`, `APP_URL`, and exact same-host origins (`req.headers.host`). |
| First-Run Settings Access Rule | `firestore.rules` | 241 | `allow get` on `/settings/{settingId}` evaluated `existing().ownerId` when the settings document did not yet exist, causing permission denials on initial sign-in. | Medium | Fixed | Added `resource == null && settingId == request.auth.uid` allowance for non-existent user settings and guarded `existing()` checks with `resource != null`. |
| Missing Composite Index Query | `src/services/detectionService.ts` | 235 | Firestore listeners combined `where('userId', '==', userId)` with `orderBy('createdAt', 'desc')`, requiring undeployed composite indexes. | Medium | Fixed | Switched to single-field `where('userId', '==', userId)` queries using automatic Firestore indexes and sorted chronologically in memory. |
| Oversized Upload Status Code & Numeric PDF Sanitization | `server.ts` | 240 | Oversized uploads returned HTTP `400`, and numeric PDF inputs did not check `Number.isFinite`. | Low | Fixed | Returned HTTP `413` for `LIMIT_FILE_SIZE` and enforced `Number.isFinite` and string length caps on `/api/reports/pdf` inputs. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server/services/geminiService.ts` | `GEMINI_API_KEY` is read strictly from server `process.env` and never exposed in client bundles. |
| Media File Upload Validation | `server/utils/security.ts`, `server.ts` | Enforces 50 MB Multer memory limit, file extension allowlist, and magic-byte header verification across MP4, MOV, AVI, MKV, MP3, WAV, JPG, JPEG, and PNG. |
| Public URL Inspection | `server.ts`, `server/utils/security.ts` | Validates schemes (`http:`/`https:`), rejects embedded credentials, blocks private/loopback/metadata IPs and restricted streaming domains, manually checks up to 3 redirects, and caps streamed download size at 20 MB. |
| Access Control & Firestore Rules | `firestore.rules` | Default-deny fallback, verified-email requirement on writes, owner isolation on `users`, `analyses`, `reports`, and `settings`, terminal lock once `status == 'archived'`, and immutable audit trails on `reports`. |
| Dependency Audit | `bun.lock` | Ran read-only `bun audit`; no direct application package vulnerabilities found (`@grpc/grpc-js` transitive notice inside `firebase` / `firebase-admin`, with no custom gRPC server exposed). |

## PoC Verification

### 1. IPv4-Mapped IPv6 Address Blocking on URL Inspection
#### Summary
| Field | Value |
|---|---|
| Issue Type | Internal Network URL Bypass |
| Impact | High |
| Affected File | `server/utils/security.ts:71` |
| Test Scenario | `assertSafePublicHttpUrl("http://[::ffff:127.0.0.1]/")` and `assertSafePublicHttpUrl("http://[::ffff:169.254.169.254]/latest/meta-data/")` |

#### How It Was Fixed
Stripped square brackets from parsed IPv6 hostnames before `net.isIP`, decoded hexadecimal `::ffff:xxxx:yyyy` segments into dotted IPv4 octets, and validated them against `isPrivateOrReservedIpv4`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `http://[::ffff:127.0.0.1]/` is parsed via `new URL(...)`, yielding `hostname = "[::ffff:7f00:1]"` | Input enters `assertSafePublicHttpUrl` |
| 2 | `unbracketedHost` strips `[` and `]` to `"::ffff:7f00:1"`, matching `net.isIP` | Identified as IPv6 address |
| 3 | `isPrivateOrReservedIp` extracts hex pair `7f00` / `1` -> `127.0.0.1` and passes to `isPrivateOrReservedIpv4` | **Rejected with Error** |

#### Conclusion
**Fix Verified** - IPv4-mapped IPv6 loopback and cloud metadata URLs are now explicitly rejected before any outbound HTTP fetch occurs.

### 2. Unauthenticated Access to Protected Backend Routes
#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Sign-In / Token Enforcement |
| Impact | High |
| Affected File | `server/middleware/auth.ts:46` |
| Test Scenario | Direct HTTP requests to `/api/auth/session`, `/api/models/registry`, `/api/models/validate-endpoint`, `/api/detection/analyze`, `/api/detection/analyze-url`, and `/api/reports/pdf` without a valid Bearer token |

#### How It Was Fixed
`requireFirebaseAuth` validates the `Authorization: Bearer <token>` header using Firebase Admin `verifyIdToken` and enforces `decoded.email_verified === true`.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Request hits protected route without `Bearer` token or with invalid JWT | Middleware `requireFirebaseAuth` runs first |
| 2 | Missing header returns HTTP `401 AUTH_REQUIRED`; invalid JWT fails `verifyIdToken` and returns HTTP `401 INVALID_TOKEN` | Blocked before handler execution |
| 3 | Missing `email_verified === true` returns HTTP `403 EMAIL_NOT_VERIFIED` | **Handled Safely** |

#### Conclusion
**Fix Verified** - Verified via live HTTP assertions against all six protected routes returning `401`.
