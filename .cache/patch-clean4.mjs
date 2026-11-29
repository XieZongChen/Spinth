import fs from 'node:fs';
let s = fs.readFileSync('.cache/clean-traces.mjs', 'utf8');
s = s.replace("  [/（\\s*[，,；;、]/g, '（'],", "  [/（\\s*[，,；;、：:]/g, '（'],\n  [/已于销账/g, '已销账'],");
fs.writeFileSync('.cache/clean-traces.mjs', s);
