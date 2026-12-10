import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const REPO = process.env.GITHUB_REPOSITORY;
const TOKEN = process.env.GH_TOKEN;
const SHA = process.env.HEAD_SHA;
const PR = process.env.PR_NUMBER;
const REPORTS = process.argv[2];

const START = '<!-- security-report:start -->';
const END = '<!-- security-report:end -->';

const ICONS = {
  success: '✅',
  failure: '❌',
  timed_out: '❌',
  cancelled: '⚪',
  neutral: '⚪',
  skipped: '⏭️',
  action_required: '⚠️',
};
const SEVERITIES = ['critical', 'high', 'medium', 'low'];

async function api(path, method = 'GET', body) {
  const res = await fetch(`https://api.github.com/${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) {
    throw new Error(`${method} ${path}: HTTP ${res.status}`);
  }
  return res.json();
}

// Some list endpoints wrap the array in an object, e.g. { check_runs: [...] }.
async function paged(path, unwrap = (data) => data) {
  const items = [];
  const sep = path.includes('?') ? '&' : '?';
  let page = 1;
  while (true) {
    const data = await api(`${path}${sep}per_page=100&page=${page}`);
    const batch = unwrap(data);
    items.push(...batch);
    if (batch.length < 100) {
      return items;
    }
    page += 1;
  }
}

function readReport(...parts) {
  try {
    // eslint-disable-next-line security/detect-non-literal-fs-filename -- fixed names under the workflow's own reports dir
    return JSON.parse(readFileSync(join(REPORTS, ...parts), 'utf8'));
  } catch {
    return null;
  }
}

async function checksSection() {
  const runs = await paged(`repos/${REPO}/commits/${SHA}/check-runs`, (data) => data.check_runs);
  const latest = new Map();
  for (const run of runs) {
    // Skip this report's own job, which is still running.
    if (run.name === 'report') {
      continue;
    }
    const current = latest.get(run.name);
    if (!current || run.started_at > current.started_at) {
      latest.set(run.name, run);
    }
  }

  const lines = ['### Checks', '', '| Check | Result |', '|---|---|'];
  const names = [...latest.keys()].sort();
  for (const name of names) {
    const run = latest.get(name);
    const icon = ICONS[run.conclusion] ?? '⏳';
    const result = run.conclusion ?? run.status;
    lines.push(`| ${name} | ${icon} [${result}](${run.html_url}) |`);
  }
  return lines;
}

async function codeScanningSection() {
  const lines = ['### Code scanning (open alerts)', ''];
  let alerts;
  try {
    alerts = await paged(`repos/${REPO}/code-scanning/alerts?ref=refs/pull/${PR}/merge&state=open`);
  } catch (err) {
    lines.push(`_Could not read alerts: ${err.message}_`);
    return lines;
  }
  if (alerts.length === 0) {
    lines.push('No open alerts.');
    return lines;
  }

  const counts = new Map();
  for (const alert of alerts) {
    const tool = alert.tool.name;
    const level = alert.rule.security_severity_level ?? 'low';
    if (!counts.has(tool)) {
      counts.set(tool, new Map(SEVERITIES.map((s) => [s, 0])));
    }
    const toolCounts = counts.get(tool);
    toolCounts.set(level, toolCounts.get(level) + 1);
  }

  lines.push('| Tool | Critical | High | Medium | Low |', '|---|---|---|---|---|');
  const tools = [...counts.keys()].sort();
  for (const tool of tools) {
    const toolCounts = counts.get(tool);
    lines.push(`| ${tool} | ${SEVERITIES.map((s) => toolCounts.get(s)).join(' | ')} |`);
  }
  lines.push('', `[All alerts](https://github.com/${REPO}/security/code-scanning?query=pr%3A${PR}+is%3Aopen)`);
  return lines;
}

function auditSection() {
  const lines = ['### Dependencies (npm audit)', ''];
  const report = readReport('npm-audit', 'npm-audit.json');
  if (!report) {
    lines.push('_No report yet._');
    return lines;
  }
  const counts = report.metadata?.vulnerabilities ?? {};
  if (!counts.total) {
    lines.push('No known vulnerabilities.');
    return lines;
  }

  lines.push('| Critical | High | Moderate | Low |', '|---|---|---|---|');
  const { critical = 0, high = 0, moderate = 0, low = 0 } = counts;
  lines.push(`| ${critical} | ${high} | ${moderate} | ${low} |`, '');
  const vulns = Object.entries(report.vulnerabilities ?? {}).sort(([a], [b]) => a.localeCompare(b));
  for (const [name, vuln] of vulns) {
    lines.push(`- \`${name}\` (${vuln.severity})`);
  }
  return lines;
}

function zapSection() {
  const lines = ['### DAST (OWASP ZAP baseline)', ''];
  const report = readReport('zap_scan', 'report_json.json');
  if (!report) {
    lines.push('_No report yet._');
    return lines;
  }
  const alerts = (report.site ?? []).flatMap((site) => site.alerts ?? []);
  if (alerts.length === 0) {
    lines.push('No alerts.');
    return lines;
  }

  lines.push('| Risk | Alert | Instances |', '|---|---|---|');
  for (const alert of alerts) {
    const risk = alert.riskdesc.split(' ')[0];
    lines.push(`| ${risk} | ${alert.name} | ${(alert.instances ?? []).length} |`);
  }
  return lines;
}

async function main() {
  const sections = [
    ['## 🔒 Security report', '', `_Commit \`${SHA.slice(0, 7)}\`. Updated automatically on every pipeline run._`],
    await checksSection(),
    await codeScanningSection(),
    auditSection(),
    zapSection(),
  ];
  const report = `${START}\n${sections.map((s) => s.join('\n')).join('\n\n')}\n${END}`;

  const pr = await api(`repos/${REPO}/pulls/${PR}`);
  let body = pr.body ?? '';
  if (body.includes(START) && body.includes(END)) {
    const before = body.split(START)[0];
    const after = body.split(END).slice(1).join(END);
    body = before + report + after;
  } else {
    body = `${body.trimEnd()}\n\n${report}`.trimStart();
  }
  await api(`repos/${REPO}/pulls/${PR}`, 'PATCH', { body });
}

await main();
