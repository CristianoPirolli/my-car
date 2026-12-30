#!/usr/bin/env bash
# Monta um banco limpo com o Nossas Contas, aplica as migrações do carro e testa.
# Usa as variáveis padrão do Postgres (PGHOST, PGUSER, PGPASSWORD).
set -euo pipefail
cd "$(dirname "$0")"
db="meu_carro_teste"
psql -qX -d postgres -c "drop database if exists $db" -c "create database $db"
run() { psql -qX -v ON_ERROR_STOP=1 -d "$db" -o /dev/null "$@"; }
run -f 00_supabase_stub.sql
# As duas pastas juntas, na ordem em que foram aplicadas no banco de verdade.
for f in $(ls nossas-contas/*.sql ../supabase/migrations/*.sql | awk -F/ '{print $NF, $0}' | sort | cut -d' ' -f2); do run -f "$f"; done
run -f 01_helpers.sql
for f in *.test.sql; do echo "== $f"; run -f "$f" 2>&1 | sed -E 's/^.*NOTICE:  //'; done
echo "Tudo certo."
