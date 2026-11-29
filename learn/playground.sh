#!/usr/bin/env bash
# Two Neo4j servers to play with step 2's shapes by hand, filled with the lesson's sample data.
#
#   learn/playground.sh up      start both, load the sample data into any that is empty, print where they are
#   learn/playground.sh reset   wipe both and load the sample data again (after you have changed things)
#   learn/playground.sh down    stop both (the data stays in their volumes)
#
# Shape A: a registration is a relationship  → Neo4j Browser http://localhost:7475  (bolt://localhost:7688)
# Shape B: a registration is a node (ADR 1)  → Neo4j Browser http://localhost:7476  (bolt://localhost:7689)
# Both log in as neo4j / devpassword. The main Neo4j (7474/7687) is not touched.
set -euo pipefail
cd "$(dirname "$0")/.."

SAMPLES=learn/lessons/step-02
cypher() { docker compose exec -T "neo4j-shape-$1" cypher-shell -u neo4j -p devpassword --format plain "${@:2}"; }

wait_healthy() {
  local name status
  name=$(docker compose ps -q "neo4j-shape-$1")
  for _ in $(seq 1 60); do
    status=$(docker inspect -f '{{.State.Health.Status}}' "$name" 2>/dev/null || true)
    [ "$status" = healthy ] && return 0
    sleep 2
  done
  echo "neo4j-shape-$1 did not become healthy" >&2
  return 1
}

load() {
  cypher "$1" < "$SAMPLES/shape-$1.cypher" >/dev/null
  echo "shape $1: loaded $(cypher "$1" 'MATCH (n) RETURN count(n)' | tail -1) nodes and $(cypher "$1" 'MATCH ()-[r]->() RETURN count(r)' | tail -1) relationships"
}

case "${1:-up}" in
  up)
    docker compose --profile playground up -d neo4j-shape-a neo4j-shape-b
    for s in a b; do
      wait_healthy "$s"
      if [ "$(cypher "$s" 'MATCH (n) RETURN count(n)' | tail -1)" = "0" ]; then load "$s"; else echo "shape $s: already has data (use reset to start over)"; fi
    done
    ;;
  reset)
    for s in a b; do
      wait_healthy "$s"
      cypher "$s" 'MATCH (n) DETACH DELETE n' >/dev/null
      load "$s"
    done
    ;;
  down)
    docker compose --profile playground stop neo4j-shape-a neo4j-shape-b
    exit 0
    ;;
  *)
    echo "usage: $0 up|reset|down" >&2
    exit 2
    ;;
esac

cat <<'EOF'

Shape A (relationship): http://localhost:7475   connect to bolt://localhost:7688
Shape B (node, ADR 1):  http://localhost:7476   connect to bolt://localhost:7689
Log in as neo4j / devpassword. Try: MATCH p=()-->() RETURN p
EOF
