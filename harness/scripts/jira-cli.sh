#!/usr/bin/env bash
# jira-cli.sh — wrapper de acli (Atlassian CLI oficial) para el ciclo autónomo del harness.
#
# Por qué existe: una rutina de Claude Code (claude.ai/code/routines) no tiene garantizado
# que el MCP de Atlassian conectado a ESTE site siga disponible/sea el mismo en la ejecución
# de la rutina, y cada cliente puede vivir en un site Jira distinto (koderspa-team para
# puntamedica/flotta, un site propio para diler). acli es un binario normal: cada proyecto
# fija su propio site/proyecto por variables de entorno, sin depender de qué MCP esté
# conectado en la sesión que ejecuta la rutina.
#
# Instalación (una vez, fuera de este script):
#   brew tap atlassian/acli && brew install acli
#   (el tap venía marcado "untrusted" por Homebrew en 2026-11 — revisar antes de confiar)
#   acli jira auth login --site <site>.atlassian.net   # una vez por site/cliente
#
# ESTADO: acli no estaba instalado al escribir este script — los comandos de abajo siguen
# la forma documentada en developer.atlassian.com/cloud/acli/reference/commands/jira/
# (grupo `jira workitem`), pero las flags exactas NO están verificadas contra una instalación
# real. Correr `acli jira workitem --help` y `acli jira workitem search --help` una vez
# instalado, y corregir cada función si el flag real difiere. No usar en la rutina autónoma
# sin haber corrido antes `jira_search_bucket` una vez a mano y confirmado la salida.
#
# Variables de entorno requeridas (una por proyecto, nunca hardcodeadas acá):
#   JIRA_SITE          ej. koderspa-team.atlassian.net
#   JIRA_PROJECT_KEY   ej. FLTT
set -euo pipefail

: "${JIRA_SITE:?falta JIRA_SITE, ej. koderspa-team.atlassian.net}"
: "${JIRA_PROJECT_KEY:?falta JIRA_PROJECT_KEY, ej. FLTT}"

# Busca el primer ticket de un bucket de prioridad, en el orden manual del backlog (Rank).
# Uso: jira_search_bucket "Highest, High"  |  jira_search_bucket "Medium"  |  jira_search_bucket "Low, Lowest"
jira_search_bucket() {
  local priorities="$1"
  local todo_status="${2:-Por hacer}"
  # TODO verificar flag real de salida JSON y de orden (`--jql`, `--fields`, `--order-by` son
  # suposiciones a partir de la estructura de `acli jira workitem` — confirmar con --help).
  acli jira workitem search \
    --site "$JIRA_SITE" \
    --jql "project = ${JIRA_PROJECT_KEY} AND status = \"${todo_status}\" AND labels not in (agent-claimed, agent-blocked, agent-pr-open) AND priority in (${priorities}) ORDER BY Rank ASC" \
    --fields "key,summary,status,priority" \
    --json
}

# Agrega un comentario a un ticket. Uso: jira_comment FLTT-123 "texto"
jira_comment() {
  local key="$1" body="$2"
  acli jira workitem comment --site "$JIRA_SITE" --key "$key" --body "$body"
}

# Agrega/quita una label. Uso: jira_label_add FLTT-123 agent-claimed | jira_label_remove FLTT-123 agent-claimed
jira_label_add() {
  acli jira workitem edit --site "$JIRA_SITE" --key "$1" --add-label "$2"
}
jira_label_remove() {
  acli jira workitem edit --site "$JIRA_SITE" --key "$1" --remove-label "$2"
}

# Transición manual al cerrar (nunca automática dentro del ciclo — ver ROUTINE-PROMPT.md).
# Uso: jira_transition FLTT-123 "Listo"
jira_transition() {
  acli jira workitem transition --site "$JIRA_SITE" --key "$1" --status "$2"
}

case "${1:-}" in
  search-bucket) shift; jira_search_bucket "$@" ;;
  comment)       shift; jira_comment "$@" ;;
  label-add)     shift; jira_label_add "$@" ;;
  label-remove)  shift; jira_label_remove "$@" ;;
  transition)    shift; jira_transition "$@" ;;
  *)
    echo "uso: jira-cli.sh {search-bucket|comment|label-add|label-remove|transition} ..." >&2
    exit 1
    ;;
esac
