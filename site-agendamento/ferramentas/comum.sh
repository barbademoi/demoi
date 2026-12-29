# Valores usados por preparar.sh, banco.sh e testes/rodar.sh (carregado com "source", não se roda sozinho).
AG_RAIZ="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
AG_BASE=${AG_BASE:-/var/lib/postgresql/agtest}        # Postgres LOCAL de teste (nunca o banco real)
AG_PORTA=${AG_PORTA:-54329}                           # relógio de verdade
AG_FIXO_PORTA=${AG_FIXO_PORTA:-54330}                 # relógio parado em 15/12/2026 10h (São Paulo)
AG_FIXO_HORA=${AG_FIXO_HORA:-2026-12-15 13:00:00}     # em UTC
AG_PGBIN=${AG_PGBIN:-/usr/lib/postgresql/16/bin}
AG_LIBFT=/usr/lib/x86_64-linux-gnu/faketime/libfaketime.so.1
AG_NODE=${AG_NODE:-$HOME/.cache/demoi-testes}         # pacotes do Node usados só nos testes (pg, http_ece)
export NODE_PATH="$AG_NODE/node_modules:$(npm root -g 2>/dev/null)"
PG="psql -h $AG_BASE/sock -p $AG_PORTA -U postgres"
PGF="psql -h $AG_BASE/fixo/sock -p $AG_FIXO_PORTA -U postgres"

ag_cria_servidor(){ # $1 = pasta
  [ -d "$1/data" ] && return 0
  mkdir -p "$1/sock"; chown -R postgres "$1"
  runuser -u postgres -- $AG_PGBIN/initdb -D "$1/data" -A trust -U postgres --encoding=UTF8 --locale=C.UTF-8 >/dev/null
}
ag_liga(){ # liga o Postgres do relógio de verdade (não faz nada se já estiver ligado)
  pg_isready -q -h "$AG_BASE/sock" -p "$AG_PORTA" && return 0
  ag_cria_servidor "$AG_BASE"
  runuser -u postgres -- $AG_PGBIN/pg_ctl -D "$AG_BASE/data" -l "$AG_BASE/log" -o "-k $AG_BASE/sock -p $AG_PORTA" -w start >/dev/null
}
ag_liga_fixo(){ # (re)liga o do relógio parado: a hora recomeça em AG_FIXO_HORA a cada rodada
  ag_cria_servidor "$AG_BASE/fixo"
  runuser -u postgres -- $AG_PGBIN/pg_ctl -D "$AG_BASE/fixo/data" -m fast stop >/dev/null 2>&1 || true
  runuser -u postgres -- env LD_PRELOAD="$AG_LIBFT" FAKETIME="@$AG_FIXO_HORA" FAKETIME_DONT_FAKE_MONOTONIC=1 \
    $AG_PGBIN/pg_ctl -D "$AG_BASE/fixo/data" -l "$AG_BASE/fixo/log" -o "-k $AG_BASE/fixo/sock -p $AG_FIXO_PORTA -c timezone=UTC" -w start >/dev/null
}
ag_monta(){ # $1 = comando psql, $2 = banco, $3 = até qual migração (número; vazio = todas). A ordem é a dos nomes em db/.
  $1 -d postgres -q -c "drop database if exists $2" -c "create database $2"
  $1 -d "$2" -q -v ON_ERROR_STOP=1 -f "$AG_RAIZ/testes/stub.sql" -f "$AG_RAIZ/testes/stub_barbermeta.sql"
  local f n a=()
  for f in "$AG_RAIZ"/db/0*.sql; do
    n=$(basename "$f"); n=${n%%[!0-9]*}
    [ -n "$3" ] && [ "$((10#$n))" -gt "$((10#$3))" ] && continue
    a+=(-c "set search_path=public,extensions" -f "$f")
  done
  $1 -d "$2" -q -v ON_ERROR_STOP=1 "${a[@]}" >/dev/null
}
ag_digital(){ # impressão digital do banco: igual à do banco real quando as migrações são as mesmas
  PGOPTIONS='-c search_path="$user",public,extensions' $PG -d "$1" -q -tA -f "$AG_RAIZ/ferramentas/impressao_digital.sql"
}
