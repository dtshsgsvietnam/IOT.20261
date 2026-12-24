# Docker Compose smoke test

- Command: `docker compose up -d --build`
- Build/start exit code: 0
- Database health: healthy
- API /api/health: ok
- Frontend HTTP: 200

| Service | State |
|---|---|
| backend | running |
| broker | running |
| db | running |
| frontend | running |
