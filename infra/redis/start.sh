#!/bin/sh
# Starts Redis with the settings the API depends on. The password comes from the Fly secret
# REDIS_PASSWORD, so it is never written into this public repo.
set -eu
: "${REDIS_PASSWORD:?REDIS_PASSWORD must be set: flyctl secrets set -a askapeer-redis-fly}"

# --maxmemory-policy noeviction: BullMQ needs it. An evicting Redis silently drops queue keys
#   under memory pressure and loses jobs; noeviction refuses the write and fails loudly.
# --maxmemory 180mb: inside the 256 MB machine, leaving room for the process itself.
# --appendonly yes, everysec: queued jobs and schedules survive a restart, losing at most 1 s.
# --bind 0.0.0.0 ::  : Fly's private network is IPv6; IPv4 kept for local checks.
# --protected-mode no: we bind beyond loopback deliberately, and the password protects it.
exec redis-server \
  --requirepass "$REDIS_PASSWORD" \
  --dir /data \
  --appendonly yes \
  --appendfsync everysec \
  --maxmemory 180mb \
  --maxmemory-policy noeviction \
  --bind 0.0.0.0 :: \
  --protected-mode no
