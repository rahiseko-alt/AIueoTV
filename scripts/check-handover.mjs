import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const handoverPath = path.join(rootDir, "docs/agents/handover.md");

const failures = [];
function assertCheck(cond, msg) {
  if (!cond) failures.push(msg);
}

if (!fs.existsSync(handoverPath)) {
  console.error("❌ docs/agents/handover.md does not exist.");
  process.exit(1);
}

const content = fs.readFileSync(handoverPath, "utf8");
const lines = content.split(/\r?\n/);

// Split entries by top-level "## " headings
const entryStarts = [];
for (let i = 0; i < lines.length; i += 1) {
  if (lines[i].startsWith("## ")) {
    entryStarts.push(i);
  }
}

assertCheck(entryStarts.length >= 1, "handover.md must contain at least 1 '## ' entry.");
assertCheck(
  entryStarts.length <= 3,
  `handover.md must contain at most 3 entries (found ${entryStarts.length}); run sh .claude/hooks/handover-trim.sh.`
);

for (const idx of entryStarts) {
  const heading = lines[idx];
  assertCheck(
    /^## \d{4}-\d{2}-\d{2}\s+\S+/.test(heading),
    `Entry heading must include YYYY-MM-DD and title: "${heading}"`
  );
}

if (entryStarts.length > 0) {
  const start = entryStarts[0];
  const end = entryStarts.length > 1 ? entryStarts[1] : lines.length;
  const latestBlock = lines.slice(start, end).join("\n");

  const requiredSlots = ["決めたこと", "次にやること", "未解決の問題"];
  const slotPatterns = [
    { name: "決めたこと", re: /(?:^|\n)(?:###\s*決めたこと|\*\*決めたこと\*\*)\s*\n([\s\S]*?)(?=\n(?:###\s*次にやること|\*\*次にやること\*\*)|$)/ },
    { name: "次にやること", re: /(?:^|\n)(?:###\s*次にやること|\*\*次にやること\*\*)\s*\n([\s\S]*?)(?=\n(?:###\s*未解決の問題|\*\*未解決の問題\*\*)|$)/ },
    { name: "未解決の問題", re: /(?:^|\n)(?:###\s*未解決の問題|\*\*未解決の問題\*\*)\s*\n([\s\S]*)$/ },
  ];

  for (const slot of slotPatterns) {
    const match = latestBlock.match(slot.re);
    assertCheck(Boolean(match), `Latest handover entry is missing required section: "${slot.name}"`);
    if (match) {
      const body = match[1].trim();
      assertCheck(body.length > 0, `Latest handover section "${slot.name}" must not be empty.`);
      assertCheck(
        !body.includes("<未記入>"),
        `Latest handover section "${slot.name}" contains placeholder "<未記入>".`
      );
    }
  }
  void requiredSlots;
}

// Secret & banned marker guardrails
assertCheck(!content.includes("_Avoid_"), "handover.md must not contain '_Avoid_'.");

const secretPatterns = [
  { name: "Stripe live/test secret", re: /\bsk_(?:live|test)_[A-Za-z0-9]{16,}/ },
  { name: "Stripe webhook secret", re: /\bwhsec_[A-Za-z0-9]{16,}/ },
  { name: "GitHub PAT", re: /\b(?:ghp|gho|github_pat)_[A-Za-z0-9_]{16,}/ },
  { name: "Private key block", re: /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/ },
  { name: "JWT token", re: /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/ },
];

for (const pat of secretPatterns) {
  assertCheck(!pat.re.test(content), `handover.md appears to contain a secret (${pat.name}).`);
}

if (failures.length > 0) {
  console.error("❌ Handover guardrail check FAILED:");
  for (const f of failures) {
    console.error(`  - ${f}`);
  }
  process.exit(1);
}

console.log(`✅ Handover guardrail check PASSED (${entryStarts.length} entries verified).`);
