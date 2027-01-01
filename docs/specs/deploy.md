---
type: infrastructure
---
# Deploy — merges to main ship themselves

Shipping is a merge, not a ritual performed by someone who remembers the steps.

## Behavior

- Pull requests run the normal typecheck, package tests, and Next.js build.
  They also build the production Docker image and start it against a disposable
  Postgres service. The container smoke test requires
  `GET /api/health` to return `{"status":"ok","db":"ok"}`.
- A push to `main` builds the web image and pushes commit-tagged and
  `latest` images to GHCR, then deploys the commit-tagged image to the
  `studyorbit-web` Container App in `studyorbit-rg`.
- The deploy workflow checks the Container App before changing it. It requires
  Single revision mode, ingress target port 3000, and an HTTP readiness probe
  on port 3000 at `/api/health`. A missing or mismatched setting fails
  preflight before the new image is deployed.
- In Single revision mode, the readiness probe is the traffic gate. The
  post-deployment smoke test is a separate external verification; it is not
  itself the mechanism that keeps the previous revision serving.
- Before deployment, the workflow records the image used by the active
  revision. If the post-deployment smoke test fails, it creates a rollback
  revision using that previous image and waits for its readiness and public
  health check. The workflow still fails so the deployment failure remains
  visible. If there is no previous image (first deployment), recovery is
  manual.
- The workflow validates GHCR pull access. A public package can be pulled
  anonymously. For a private package, provide the `GHCR_USERNAME` and
  `GHCR_TOKEN` GitHub Actions secrets so the workflow configures the
  Container App registry credentials before deploying.
- Application secrets (`DATABASE_URL`, storage credentials, and GitHub OAuth
  credentials) live in Container Apps settings, not in the repository.
  `.env.example` documents local environment variables; actual env files
  are excluded from the Docker build context.
- `PG_POOL_MAX=1` against the shared class Postgres — connection etiquette.

## Required Azure configuration

The Container App is provisioned outside this repository. Before the first
deployment, confirm:

- The app is `studyorbit-web` in resource group `studyorbit-rg`.
- Ingress is enabled and its target port is `3000`.
- Active revision mode is `Single`.
- A container HTTP readiness probe calls `/api/health` on port `3000`.
  The probe must treat HTTP 503 as not ready. This is essential because the
  health route returns 503 when its database query fails.
- The app has its production `DATABASE_URL`, GitHub OAuth client ID and
  secret, Auth.js secret, and any required storage settings configured.
- The image can be pulled from GHCR. Either make
  `ghcr.io/jasonh-1/studyorbit-web` public, or add repository Actions secrets
  `GHCR_USERNAME` and `GHCR_TOKEN`. The token needs package read access;
  the workflow's `GITHUB_TOKEN` publishes the image.
- The `AZURE_CREDENTIALS` GitHub Actions secret authorizes the workflow to
  update the Container App.

The deploy workflow checks the app's mode, target port, and readiness probe
on every run. It does not silently create or repair manually provisioned Azure
infrastructure.

## Error states

| Failure | What happens |
|---|---|
| Required Azure mode, port, or readiness probe is missing | Preflight fails before the app is updated |
| GHCR image cannot be pulled anonymously and no credentials are configured | Preflight fails before the app is updated |
| Image build fails | CI is red; deployment does not run |
| New revision fails its readiness probe | Single revision mode does not move traffic to the unready revision |
| New revision passes readiness but external smoke test fails | Workflow creates a new revision from the previous image and verifies it; workflow remains failed |
| First deployment fails its smoke test | No previous image exists for automatic rollback; manual recovery is required |
| Rollback revision fails readiness or public health check | Workflow fails and calls for immediate manual inspection |

## Constraints & decisions

- GHCR, not ACR — container image registry for the project.
- Container Apps consumption, min replicas 0 (scale-to-zero is the default
  posture); anything needing always-on gets its own discussion.
- The worker deploys separately (as a Functions timer when precomputation
  arrives — an epic ticket, not part of the base deploy).

## Verify

- On a pull request, confirm typecheck, package tests, Next.js build, Docker
  image build, and container health smoke test all pass.
- Before the first deployment, verify the required Azure settings above and
  GHCR pull access.
- After deployment, check the public `/api/health` response and the active
  Container Apps revision.
- Periodically run a broken-revision drill and confirm the rollback behavior.
- A one-line PR reaches the live URL in less than 10 minutes, untouched by
  hands.
