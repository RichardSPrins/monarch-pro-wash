#!/usr/bin/env bash
# Turn on full-text search for the posts collection.
#
# WHY SEARCH RETURNED NOTHING. /search called emdash's search(), which calls
# searchCollection(), which opens with:
#
#     const config = await new FTSManager(db).getSearchConfig(collection);
#     if (!config?.enabled) return { items: [] };
#
# `posts.search_config` was NULL, so every query returned an empty list with no
# error. The page's own `.catch(() => null)` meant even a thrown error would
# have looked the same. Two layers of silence over one missing row.
#
# `posts.supports` ALREADY contained "search". What was missing was the FTS5
# index. The seed only enables search when a collection has at least one
# searchable field (seed/apply.ts), and every field on posts had searchable=0,
# so the seed skipped it and nothing ever created the index.
#
# Marking fields searchable in SQL is NOT enough on its own: the FTS5 virtual
# table and its sync triggers have to be created too, and the trigger form is
# delicate (external-content FTS5 corrupts if a DELETE is written the obvious
# way). So this calls EmDash's own endpoint and lets it build them.
#
# Run against the LOCAL dev server: D1 is bound with remote:true, so the index
# is created in the production database and the live site picks it up with no
# deploy. Needs the dev server up.

set -euo pipefail
DB=monarch-pro-wash-db
BASE=${BASE:-http://localhost:4321}
JAR=$(mktemp)

echo "1. marking title, description and body searchable"
npx wrangler d1 execute "$DB" --remote --command \
  "UPDATE _emdash_fields SET searchable=1 WHERE slug IN ('title','description','body') \
   AND collection_id=(SELECT id FROM _emdash_collections WHERE slug='posts')" >/dev/null

echo "2. authenticating against $BASE"
curl -sf -X POST "$BASE/_emdash/api/auth/dev-bypass" -c "$JAR" >/dev/null

echo "3. building the FTS index"
curl -sf -X POST "$BASE/_emdash/api/search/enable" -b "$JAR" \
  -H "content-type: application/json" \
  -H "X-EmDash-Request: 1" \
  -H "Origin: $BASE" \
  -d '{"collection":"posts","enabled":true}'
echo
rm -f "$JAR"
