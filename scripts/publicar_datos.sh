#!/usr/bin/env bash
# Publica en la rama actual el commit de datos que acaba de hacer un workflow.
#
# Varias tareas programadas escriben en main y a veces coinciden: si otra se
# adelanta, GitHub rechaza el push. Se recoloca el commit encima de lo nuevo y se
# reintenta. Nunca fuerza: si hay un conflicto de verdad, deshace y falla a la vista.
set -euo pipefail

rama="${GITHUB_REF_NAME:-$(git rev-parse --abbrev-ref HEAD)}"
espera="${PUBLICAR_ESPERA_S:-5}"

for intento in 1 2 3 4 5; do
  if ! git pull --rebase --autostash origin "$rama"; then
    git rebase --abort 2>/dev/null || true
    echo "::error::Conflicto al recolocar los datos sobre $rama; no se publica nada."
    exit 1
  fi
  if git push origin "HEAD:$rama"; then
    exit 0
  fi
  echo "Otra tarea ha publicado a la vez (intento $intento de 5)."
  sleep $((intento * espera))
done

echo "::error::No se ha podido publicar en $rama tras 5 intentos."
exit 1
