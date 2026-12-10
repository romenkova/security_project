# Project 18: Secure DevOps Pipeline with Automated Vulnerability Detection

This project focuses on designing, implementing, and securing a DevOps pipeline by integrating automated security checks. This approach will bridge the gap between software development and cybersecurity, ensuring that code pushed through the pipeline is automatically checked for vulnerabilities.

## Build a Secure CI/CD Pipeline

- Watch walkthrough videos
- Create a source code repository
- Set up automated testing
- Deploy code changes to production
- Incorporate security checks
- Use linting tools
- Run vulnerability analysis
- Ensure a secure software development process

Your tasks are:

1. Develop a pipeline that incorporates best practices in security for the CI/CD stages (e.g., code review, build, test, deploy).
2. Integrate tools that check for vulnerabilities in dependencies, code quality, and known security issues.
3. Set up static analysis tools (like SonarQube, CodeQL) and dynamic security testing (e.g., OWASP ZAP).
4. For projects deployed using containers (e.g., Docker), integrate container scanning to ensure images are free from vulnerabilities.
5. Set up alerting and reporting tools for real-time notifications when vulnerabilities are detected..

---

## Architecture

```
PR opened
  │
  ├─ Lint (ESLint + security plugin, Hadolint)
  ├─ Unit tests (node --test)
  ├─ Secret scan (Gitleaks)
  ├─ Dependency scan (npm audit, Dependabot)
  ├─ SAST (CodeQL, SonarCloud quality gate)
  ├─ Build Docker image
  ├─ Container scan (Trivy)
  └─ DAST (OWASP ZAP baseline against running container)
        │
   all checks pass + review approved
        │
     merge to main
        │
   Deploy (manual approval via GitHub Environments)

Findings → SARIF → GitHub Security tab
Failures → Telegram notification
```

## Tool stack

| Concern | Tool | Fails build on |
|---|---|---|
| Linting | ESLint + `eslint-plugin-security` | errors |
| Dockerfile lint | Hadolint | warnings+ |
| Unit tests | `node --test` | any failure |
| Secrets | Gitleaks, GitHub push protection | any finding |
| Dependencies | `npm audit`, Dependabot | high/critical |
| SAST | CodeQL, SonarCloud | new alerts / quality gate |
| Container | Trivy | high/critical |
| DAST | OWASP ZAP baseline | high-risk alerts |
| Reporting | GitHub Security tab (SARIF), job summaries | — |
| Alerting | Telegram | — |

## Progress

### Step 1: Repo and baseline

- `src/`: Express service with `GET /` and `GET /health`; tests in `test/` (`node --test`).
- CI (`.github/workflows/ci.yml`) runs `npm ci` and `npm test` on every PR and push to `main`.
- Read-only workflow permissions; checkout doesn't store the git token.
- Actions pinned to commit SHAs, since a tag can be moved to point at different code.
- `CODEOWNERS` requires the owners' review; `SECURITY.md` asks people to report vulnerabilities privately.
- Repo: https://github.com/romenkova/security_project

### Step 2: Code and dependency checks

- **ESLint** with `eslint-plugin-security` (`npm run lint`).
- **npm audit** fails on high/critical advisories.
- **Gitleaks** scans the full git history, since removed secrets stay in it. GitHub secret scanning and push protection are also on.
- **CodeQL** (`security-extended` queries) runs on PRs, on pushes to `main` and weekly. Findings go to the Security tab.
- **SonarCloud** fails if the quality gate doesn't pass 
- **Dependabot** (`.github/dependabot.yml`) opens weekly update PRs for npm packages and GitHub Actions.

### Step 3: Containers

- **Multi-stage Dockerfile:** dependencies are installed in `node:22-alpine` with `--omit=dev --ignore-scripts`.
- **Distroless runtime:** `distroless/nodejs22` has no shell or package manager, and runs as a non-root user.
- **Pinned base images:** both are pinned by digest.
- **`.dockerignore`:** excludes `.git`, tests, `.env` files and docs.
- **Hadolint** lints the Dockerfile and fails on warnings.
- **Trivy** scans the image and fails on fixable high/critical vulnerabilities. It also uploads a CycloneDX SBOM as an artifact.

### Step 4: Dynamic testing

- **DAST workflow** (`.github/workflows/dast.yml`): builds the image, starts the container and waits for `/health`.
- **OWASP ZAP baseline** scans the running app and fails on any alert.
- **Security headers** via `helmet`: CSP, `X-Content-Type-Options`, `X-Frame-Options: DENY`, HSTS, COOP/CORP/COEP. `X-Powered-By` is removed.
- **Strict CSP:** the app serves no HTML, so everything is `'none'` (`default-src`, `base-uri`, `form-action`, `frame-ancestors`).
- **Custom 404 and error handlers**, since Express's defaults overwrite the CSP header.
- **`.zap/rules.tsv`** ignores ZAP rule 10049 (Non-Storable Content), which is informational and caused by our own `no-store`.
- **Extra headers:** `Permissions-Policy` disables camera, microphone and geolocation; `Cache-Control: no-store`.
- A test checks that the headers are present.

### Step 5: Alerting and reporting

- **Security tab:** CodeQL, Trivy and Hadolint findings go to GitHub's Security tab as SARIF.
- **Trivy:** the report includes every severity; the gate still fails only on fixable high/critical.
- **Artifacts:** the ZAP HTML/JSON report and the SBOM are saved with each run.
- **Telegram** (`.github/workflows/notify.yml`): a message with the workflow name, branch and run link whenever CI, CodeQL, Container, DAST or SonarCloud fails.
- **PR security report** (`.github/workflows/pr-report.yml`): once all the other workflows on a PR have finished, the PR description gets a report section with:
  - every check's result
  - open code scanning alerts per tool and severity
  - `npm audit` counts
  - ZAP alerts

### Step 6: Validation

A deliberately insecure PR, never merged, to prove the pipeline catches real problems:

| Planted issue | Caught by |
|---|---|
| Hardcoded API key (fake) | Gitleaks ❌ |
| `lodash@4.17.4` (critical: prototype pollution, command injection) | npm audit ❌, Trivy ❌ |
| Container runs as root | Hadolint ❌ (DL3002) |
| Command injection in `GET /ping` (`exec` with user input) | CodeQL ❌ (critical `js/command-line-injection`, plus high `js/missing-rate-limiting`) |
| Prototype pollution in `POST /settings` (`_.merge` on request body) | CodeQL ❌ (medium `js/prototype-pollution`) |
