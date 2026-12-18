# Severity and output format

## Severity

| Level | Meaning | Merge? |
|---|---|---|
| CRITICAL | Data loss, security hole, crash on a common path, wrong results shown to users | Block |
| HIGH | Bug on a realistic edge case, missing test on critical logic, silent failure | Fix before merge |
| MEDIUM | Maintainability risk, weak test, unclear error message, minor inaccuracy | Fix or ticket |
| LOW | Optional improvement | Author's call |

Only findings with confidence ≥ 80 are reported. Confidence is how sure you are that the issue is real **after** checking the surrounding code, not how bad it would be.

## Output (human-readable, default)

```
## Verdict
<1–3 sentences: safe to merge? biggest risk? what was triaged and which lenses ran>

## Findings
1. [CRITICAL] path/to/file.js:42 — <what breaks>
   Trigger: <input or state that causes it>
   Fix: <concrete change, code if short>
2. [HIGH] ...

## Not checked
- <what you could not verify and why>
```

## Output (machine-readable, when asked for JSON or for CI)

```json
{
  "triage": "complex",
  "lenses": ["correctness", "tests", "security"],
  "lenses_skipped": [{"lens": "types-and-data", "reason": "no typed files changed"}],
  "findings": [
    {
      "severity": "HIGH",
      "confidence": 88,
      "file": "js/claims.js",
      "line": 57,
      "lens": "error-handling",
      "issue": "fetch failure returns [] so the farmer sees 'no claims' instead of an error",
      "trigger": "network offline when opening the claims screen",
      "fix": "return {error} and render the retry state"
    }
  ],
  "early_exit": false
}
```
