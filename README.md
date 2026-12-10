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
| Alerting | Telegram integraion | — |

## Progress

### Step 1: Repository & baseline

- Node.js (Express) service in `src/` with `GET /` and `GET /health`, and tests in `test/` using the built-in `node --test` runner
- CI workflow (`.github/workflows/ci.yml`) runs `npm ci` and `npm test` on every pull request and on each push to `main`
- Workflow permissions cut down to `contents: read`, and checkout doesn't keep the git credentials
- Third-party actions pinned to full commit SHAs, not tags
- `.github/CODEOWNERS`: every change needs the owner's review
- `SECURITY.md`: vulnerabilities are reported privately, not as public issues
- Repository published at https://github.com/romenkova/security_project
- Branch protection on `main`:
  - changes go in only through a pull request
  - the `test` check must pass, and the branch must be up to date with `main`
  - every PR conversation must be resolved before merging
  - the rules apply to admins too
  - force pushes and deleting the branch are blocked

### Step 2: Code & dependency security

- **Linting:** ESLint with `eslint-plugin-security` (`npm run lint`, `lint` job in CI)
- **Dependency scanning:**
  - the `audit` job runs `npm audit --audit-level=high` and fails on high/critical advisories
  - Dependabot alerts and automatic security update PRs are on
  - `.github/dependabot.yml` also schedules weekly version updates for npm packages and GitHub Actions
- **Secret scanning:**
  - Gitleaks scans the full git history on every PR and push (`gitleaks` job)
  - GitHub secret scanning with push protection is on as well
- **SAST:**
  - CodeQL (`.github/workflows/codeql.yml`) runs with the `security-extended` query suite on PRs, on pushes to `main` and weekly
  - its results appear in the repository's Security tab
- **Code quality:** SonarCloud (`.github/workflows/sonarcloud.yml`) waits for the quality gate and fails if it doesn't pass
