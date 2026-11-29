// Turns a pgTAP test file into one SQL batch for a hosted dev database (no Docker needed):
// results are collected in t.tap and returned by raising an exception, which also rolls
// everything back. Usage: node scripts/hosted-test.mjs supabase/tests/database/x.test.sql > out.sql
import { readFileSync } from "node:fs";

const src = readFileSync(process.argv[2], "utf8");
const out = [];
for (const line of src.split("\n")) {
  if (/^\s*(begin|rollback);\s*$/.test(line)) continue;
  if (/^create schema t;/.test(line)) {
    out.push(line, "create table t.tap (id serial primary key, line text);",
      "grant all on t.tap to authenticated, anon;", "grant usage on all sequences in schema t to authenticated, anon;");
    continue;
  }
  out.push(/^select (plan|is|isnt|ok|throws_ok|lives_ok)\(|^select \* from finish\(\)/.test(line)
    ? `insert into t.tap(line) ${line}` : line);
}
out.push("reset role;", "do $$ begin raise exception E'TAP\n%', (select string_agg(line, E'\n' order by id) from t.tap); end $$;");
process.stdout.write(out.join("\n"));
