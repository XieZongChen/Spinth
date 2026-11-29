import fs from 'node:fs';
let s = fs.readFileSync('.cache/clean-traces.mjs', 'utf8');
s = s.replace("ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text, undefined, kind)", "ts.createScanner(ts.ScriptTarget.Latest, false, ts.LanguageVariant.Standard, text)");
s = s.replace("[/批次\\s*[一二三四五六七八九十\\d]+\\s*/g, ''],", "[/批次\\s*(?:[A-Za-z]\\s*)?(?:[A-Za-z]\\d+|[一二三四五六七八九十\\d]+)\\s*/g, ''],");
s = s.replace("  [/——\\s*）/g, '）'],", "  [/——\\s*）/g, '）'],\n  [/([（，、；])\\s*[一二三四五六七八九十\\d]+\\s+(?=(?:拆出|收编|自本服务))/g, '$1'],");
fs.writeFileSync('.cache/clean-traces.mjs', s);
