import fs from 'node:fs';
import path from 'node:path';

const TOKEN = process.env.GITHUB_TOKEN;
const USERNAME = process.env.USERNAME || 'Dzee69';
const OUT_DIR = process.env.OUT_DIR || 'output_dist';

if (!TOKEN) {
  console.error('Missing GITHUB_TOKEN / METRICS_TOKEN environment variable.');
  process.exit(1);
}

async function gql(query, variables = {}) {
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
      'User-Agent': 'dzee69-profile-stats-generator',
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) {
    throw new Error(`GraphQL error: ${JSON.stringify(json.errors || json)}`);
  }
  return json.data;
}

function esc(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function fmtDate(iso) {
  if (!iso) return '-';
  const [y, m, d] = iso.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[(m || 1) - 1]} ${d}, ${y}`;
}

function fmtShortRange(start, end) {
  if (!start || !end) return 'No streak yet';
  if (start === end) return fmtDate(start);
  const [sy, sm, sd] = start.split('-').map(Number);
  const [ey, em, ed] = end.split('-').map(Number);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  if (sy === ey) {
    return `${months[sm - 1]} ${sd} - ${months[em - 1]} ${ed}, ${ey}`;
  }
  return `${months[sm - 1]} ${sd}, ${sy} - ${months[em - 1]} ${ed}, ${ey}`;
}

function getTodayJakartaISO() {
  const now = new Date();
  const jakartaMs = now.getTime() + 7 * 60 * 60 * 1000;
  return new Date(jakartaMs).toISOString().slice(0, 10);
}

function prevDayISO(iso) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function computeRank(totalContribs, totalRepos, totalPRs, totalStars) {
  const score = totalContribs * 1.2 + totalRepos * 6 + totalPRs * 5 + totalStars * 10;
  if (score >= 500) return { label: 'S', pct: 0.94 };
  if (score >= 300) return { label: 'A+', pct: 0.86 };
  if (score >= 150) return { label: 'A', pct: 0.78 };
  if (score >= 80) return { label: 'B+', pct: 0.68 };
  if (score >= 30) return { label: 'B', pct: 0.56 };
  return { label: 'C', pct: 0.42 };
}

function renderStatsSvg(stats, theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0D1117' : '#FFFFFF';
  const border = isDark ? '#7F1D1D' : '#E2E8F0';
  const titleColor = isDark ? '#F87171' : '#9F1239';
  const iconColor = isDark ? '#EF4444' : '#DC2626';
  const textColor = isDark ? '#E5E7EB' : '#334155';
  const valueColor = isDark ? '#FFFFFF' : '#0F172A';
  const trackColor = isDark ? '#2A1215' : '#FEE2E2';
  const gradStart = isDark ? '#DC2626' : '#991B1B';
  const gradMid = isDark ? '#EF4444' : '#DC2626';
  const gradEnd = '#F97316';

  const r = 38;
  const circ = +(2 * Math.PI * r).toFixed(2);
  const dashOffset = +(circ * (1 - stats.rank.pct)).toFixed(2);

  const rows = [
    { label: 'Total Contributions', value: stats.totalContributions.toLocaleString('en-US') },
    { label: 'Total Commits', value: stats.totalCommits.toLocaleString('en-US') },
    { label: 'Repositories', value: stats.totalRepos.toLocaleString('en-US') },
    { label: 'Pull Requests & Issues', value: (stats.totalPRs + stats.totalIssues).toLocaleString('en-US') },
    { label: 'Total Stars Earned', value: stats.totalStars.toLocaleString('en-US') },
  ];

  const rowsXml = rows.map((row, idx) => {
    const y = 66 + idx * 24;
    return `
    <circle cx="28" cy="${y - 4}" r="3" fill="${iconColor}" />
    <text x="40" y="${y}" class="label">${esc(row.label)}:</text>
    <text x="278" y="${y}" text-anchor="end" class="val">${esc(row.value)}</text>`;
  }).join('');

  return `<svg width="450" height="190" viewBox="0 0 450 190" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="crimson-orange-ring" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${gradStart}" />
      <stop offset="50%" stop-color="${gradMid}" />
      <stop offset="100%" stop-color="${gradEnd}" />
    </linearGradient>
    <linearGradient id="crimson-orange-dot" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${gradMid}" />
      <stop offset="100%" stop-color="${gradEnd}" />
    </linearGradient>
  </defs>
  <style>
    .title { font: 700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: url(#crimson-orange-dot); }
    .label { font: 500 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${textColor}; }
    .val   { font: 700 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${valueColor}; }
    .grade { font: 800 24px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${valueColor}; }
    .sub   { font: 500 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${textColor}; opacity: 0.75; }
  </style>
  <rect x="0.5" y="0.5" width="449" height="189" rx="8" fill="${bg}" stroke="${border}" />
  <text x="24" y="34" class="title">${esc(stats.displayName)}'s GitHub Stats</text>
  ${rowsXml}
  <g transform="translate(366, 102)">
    <circle cx="0" cy="0" r="${r}" fill="none" stroke="${trackColor}" stroke-width="6" />
    <circle cx="0" cy="0" r="${r}" fill="none" stroke="url(#crimson-orange-ring)" stroke-width="6"
      stroke-linecap="round" stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}"
      transform="rotate(-90)" />
    <text x="0" y="7" text-anchor="middle" class="grade">${esc(stats.rank.label)}</text>
    <text x="0" y="55" text-anchor="middle" class="sub">All Repos</text>
  </g>
</svg>
`;
}

function renderLangsSvg(langs, theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0D1117' : '#FFFFFF';
  const border = isDark ? '#7F1D1D' : '#E2E8F0';
  const titleColor = isDark ? '#F87171' : '#9F1239';
  const textColor = isDark ? '#E5E7EB' : '#334155';
  const mutedColor = isDark ? '#9CA3AF' : '#64748B';

  const barX = 24;
  const barY = 50;
  const barW = 302;
  const barH = 10;

  let curX = barX;
  const segments = langs.map((l, i) => {
    const segW = i === langs.length - 1
      ? Math.max(0, barX + barW - curX)
      : +(barW * (l.pct / 100)).toFixed(2);
    const rect = `<rect x="${curX.toFixed(2)}" y="${barY}" width="${segW.toFixed(2)}" height="${barH}" fill="${l.color}" />`;
    curX += segW;
    return rect;
  }).join('');

  const itemsXml = langs.map((l, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const x = col === 0 ? 24 : 185;
    const y = 86 + row * 28;
    return `
    <circle cx="${x + 5}" cy="${y - 4}" r="4.5" fill="${l.color}" />
    <text x="${x + 16}" y="${y}" class="lang">${esc(l.name)} <tspan class="pct">${l.pct.toFixed(1)}%</tspan></text>`;
  }).join('');

  return `<svg width="350" height="190" viewBox="0 0 350 190" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="langs-title-grad" x1="0%" y1="0%" x2="100%" y2="0%">
      <stop offset="0%" stop-color="${isDark ? '#EF4444' : '#991B1B'}" />
      <stop offset="100%" stop-color="#F97316" />
    </linearGradient>
    <clipPath id="lang-bar-clip">
      <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" rx="5" />
    </clipPath>
  </defs>
  <style>
    .title { font: 700 16px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: url(#langs-title-grad); }
    .lang  { font: 600 12.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${textColor}; }
    .pct   { font: 500 12px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${mutedColor}; }
  </style>
  <rect x="0.5" y="0.5" width="349" height="189" rx="8" fill="${bg}" stroke="${border}" />
  <text x="24" y="34" class="title">Most Used Languages</text>
  <g clip-path="url(#lang-bar-clip)">
    <rect x="${barX}" y="${barY}" width="${barW}" height="${barH}" fill="${isDark ? '#1F2937' : '#F1F5F9'}" />
    ${segments}
  </g>
  ${itemsXml}
</svg>
`;
}

function renderStreakSvg(streak, theme) {
  const isDark = theme === 'dark';
  const bg = isDark ? '#0D1117' : '#FFFFFF';
  const border = isDark ? '#7F1D1D' : '#E2E8F0';
  const divider = isDark ? '#7F1D1D' : '#E2E8F0';
  const gradStart = isDark ? '#DC2626' : '#991B1B';
  const gradEnd = '#F97316';
  const numColor = isDark ? '#FFFFFF' : '#0F172A';
  const sideLabel = isDark ? '#D1D5DB' : '#334155';
  const dateColor = isDark ? '#9CA3AF' : '#64748B';

  return `<svg width="520" height="175" viewBox="0 0 520 175" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="streak-grad" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${gradStart}" />
      <stop offset="100%" stop-color="${gradEnd}" />
    </linearGradient>
    <linearGradient id="streak-fire" x1="0%" y1="100%" x2="0%" y2="0%">
      <stop offset="0%" stop-color="#DC2626" />
      <stop offset="100%" stop-color="#FB923C" />
    </linearGradient>
  </defs>
  <style>
    .num   { font: 800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${numColor}; }
    .cnum  { font: 800 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${numColor}; }
    .lbl   { font: 600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${sideLabel}; }
    .clbl  { font: 700 13.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: url(#streak-grad); }
    .date  { font: 400 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif; fill: ${dateColor}; }
  </style>
  <rect x="0.5" y="0.5" width="519" height="174" rx="8" fill="${bg}" stroke="${border}" />

  <!-- Dividers -->
  <line x1="173" y1="26" x2="173" y2="149" stroke="${divider}" stroke-width="1" />
  <line x1="347" y1="26" x2="347" y2="149" stroke="${divider}" stroke-width="1" />

  <!-- Left: Total Contributions -->
  <text x="86" y="76" text-anchor="middle" class="num">${esc(streak.total.toLocaleString('en-US'))}</text>
  <text x="86" y="106" text-anchor="middle" class="lbl">Total Contributions</text>
  <text x="86" y="130" text-anchor="middle" class="date">${esc(streak.firstDate ? `${fmtDate(streak.firstDate)} - Present` : 'Present')}</text>

  <!-- Center: Current Streak -->
  <circle cx="260" cy="64" r="36" fill="none" stroke="url(#streak-grad)" stroke-width="4.5" />
  <rect x="247" y="18" width="26" height="20" fill="${bg}" />
  <path d="M260 18 C262 23 267 25 266 31 C265 35 262 37 260 37 C257 37 254 34 254 30 C254 27 256 25 257 23 C257 26 259 27 260 25 C261 23 260 20 260 18 Z" fill="url(#streak-fire)" />
  <text x="260" y="74" text-anchor="middle" class="cnum">${esc(streak.current)}</text>
  <text x="260" y="122" text-anchor="middle" class="clbl">Current Streak</text>
  <text x="260" y="144" text-anchor="middle" class="date">${esc(fmtShortRange(streak.currentStart, streak.currentEnd))}</text>

  <!-- Right: Longest Streak -->
  <text x="433" y="76" text-anchor="middle" class="num">${esc(streak.longest)}</text>
  <text x="433" y="106" text-anchor="middle" class="lbl">Longest Streak</text>
  <text x="433" y="130" text-anchor="middle" class="date">${esc(fmtShortRange(streak.longestStart, streak.longestEnd))}</text>
</svg>
`;
}

async function main() {
  const baseQuery = `
    query($login: String!) {
      user(login: $login) {
        name
        login
        createdAt
        contributionsCollection {
          contributionYears
        }
        pullRequests(first: 1) { totalCount }
        issues(first: 1) { totalCount }
        repositories(first: 100, affiliations: [OWNER, COLLABORATOR], isFork: false) {
          totalCount
          nodes {
            stargazerCount
            languages(first: 10, orderBy: { field: SIZE, direction: DESC }) {
              edges {
                size
                node { name color }
              }
            }
          }
        }
      }
    }
  `;

  const yearQuery = `
    query($login: String!, $from: DateTime!, $to: DateTime!) {
      user(login: $login) {
        contributionsCollection(from: $from, to: $to) {
          totalCommitContributions
          restrictedContributionsCount
          contributionCalendar {
            weeks {
              contributionDays {
                date
                contributionCount
              }
            }
          }
        }
      }
    }
  `;

  const baseData = await gql(baseQuery, { login: USERNAME });
  const user = baseData.user;
  if (!user) throw new Error(`User ${USERNAME} not found`);

  const years = [...(user.contributionsCollection?.contributionYears || [])].sort((a, b) => a - b);
  const currentYear = Number(getTodayJakartaISO().slice(0, 4));
  if (!years.includes(currentYear)) years.push(currentYear);

  const dayMap = new Map();
  let totalCommits = 0;

  for (const yr of years) {
    const from = `${yr}-01-01T00:00:00Z`;
    const to = `${yr}-12-31T23:59:59Z`;
    const yData = await gql(yearQuery, { login: USERNAME, from, to });
    const cc = yData.user?.contributionsCollection;
    if (!cc) continue;
    totalCommits += (cc.totalCommitContributions || 0) + (cc.restrictedContributionsCount || 0);
    for (const w of cc.contributionCalendar?.weeks || []) {
      for (const d of w.contributionDays || []) {
        if (!dayMap.has(d.date) || d.contributionCount > dayMap.get(d.date)) {
          dayMap.set(d.date, d.contributionCount);
        }
      }
    }
  }

  // Sort dates up to today (Asia/Jakarta)
  const todayISO = getTodayJakartaISO();
  const sortedDates = [...dayMap.keys()].filter((d) => d <= todayISO).sort();
  let totalContributions = 0;
  let firstContribDate = null;

  let longest = 0;
  let longestStart = null;
  let longestEnd = null;
  let run = 0;
  let runStart = null;

  for (const d of sortedDates) {
    const cnt = dayMap.get(d) || 0;
    totalContributions += cnt;
    if (cnt > 0) {
      if (!firstContribDate) firstContribDate = d;
      if (run === 0) runStart = d;
      run += 1;
      if (run >= longest) {
        longest = run;
        longestStart = runStart;
        longestEnd = d;
      }
    } else {
      run = 0;
      runStart = null;
    }
  }

  // Current streak: start at today if >0, else yesterday if >0
  let current = 0;
  let currentStart = null;
  let currentEnd = null;
  let cursor = (dayMap.get(todayISO) || 0) > 0 ? todayISO : prevDayISO(todayISO);
  if ((dayMap.get(cursor) || 0) > 0) {
    currentEnd = cursor;
    while ((dayMap.get(cursor) || 0) > 0) {
      current += 1;
      currentStart = cursor;
      cursor = prevDayISO(cursor);
    }
  }

  // Aggregate languages across owned + collaborator repos (including private!)
  const langTotals = new Map();
  let totalStars = 0;
  const repoNodes = user.repositories?.nodes || [];
  for (const repo of repoNodes) {
    totalStars += repo.stargazerCount || 0;
    for (const edge of repo.languages?.edges || []) {
      const name = edge.node?.name;
      if (!name) continue;
      const prev = langTotals.get(name) || { name, color: edge.node.color || '#EF4444', size: 0 };
      prev.size += edge.size || 0;
      langTotals.set(name, prev);
    }
  }

  const allLangs = [...langTotals.values()].sort((a, b) => b.size - a.size);
  const top6 = allLangs.slice(0, 6);
  const topSum = top6.reduce((acc, l) => acc + l.size, 0) || 1;
  const formattedLangs = top6.map((l) => ({
    name: l.name,
    color: l.color,
    pct: (l.size / topSum) * 100,
  }));

  const statsObj = {
    displayName: 'Deideng Saragih',
    totalContributions,
    totalCommits,
    totalRepos: user.repositories?.totalCount || repoNodes.length,
    totalPRs: user.pullRequests?.totalCount || 0,
    totalIssues: user.issues?.totalCount || 0,
    totalStars,
    rank: computeRank(totalContributions, user.repositories?.totalCount || 0, user.pullRequests?.totalCount || 0, totalStars),
  };

  const streakObj = {
    total: totalContributions,
    firstDate: firstContribDate || user.createdAt?.slice(0, 10),
    current,
    currentStart,
    currentEnd,
    longest,
    longestStart,
    longestEnd,
  };

  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'stats-dark.svg'), renderStatsSvg(statsObj, 'dark'), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'stats-light.svg'), renderStatsSvg(statsObj, 'light'), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'langs-dark.svg'), renderLangsSvg(formattedLangs, 'dark'), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'langs-light.svg'), renderLangsSvg(formattedLangs, 'light'), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'streak-dark.svg'), renderStreakSvg(streakObj, 'dark'), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'streak-light.svg'), renderStreakSvg(streakObj, 'light'), 'utf8');

  console.log('Generated real private-aware SVGs:', {
    totalContributions,
    totalCommits,
    totalRepos: statsObj.totalRepos,
    currentStreak: current,
    longestStreak: longest,
    topLangs: formattedLangs.map((l) => `${l.name} ${l.pct.toFixed(1)}%`),
  });
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
