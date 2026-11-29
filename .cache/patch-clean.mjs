import fs from 'node:fs';
let s = fs.readFileSync('.cache/clean-traces.mjs', 'utf8');
s = s.replace("  [/第[一二三四五六七八九十\\d]+刀\\s*/g, ''],\n  [/批刀\\s*/g, ''],", "  [/第[一二三四五六七八九十\\d]+刀\\s*[一二三四五六七八九十\\d]*\\s*/g, ''],\n  [/批刀\\s*[一二三四五六七八九十\\d]+\\s*/g, ''],\n  [/批刀\\s*/g, ''],");
s = s.replace("  [/——\\s*）/g, '）'],", "  [/——\\s*）/g, '）'],\n  [/——\\s*[：:]/g, '——'],\n  [/([，。；：、])\\s+(?=[\\u4e00-\\u9fa5])/g, '$1'],");
fs.writeFileSync('.cache/clean-traces.mjs', s);
