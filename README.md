## Earthquakes page

`/earthquakes` shows the daily earthquake count and average magnitude as two small charts or a table, for a date range
(`EarthquakeDaily.svelte`, `MiniDailyChart.svelte`). The data comes from the backend (`GET /earthquakes/range` and
`/earthquakes/daily`, called through `EarthquakeAPIService` in `src/services/apiService.ts`). A day missing from one measure
is shown as no data, not as zero.

The data itself is produced by a separate Airflow pipeline (repository
[earthquake](https://github.com/SergeyKharkovshchenko/earthquake): USGS API, object storage, PostgreSQL data marts); how the
backend reads it is described in the backend README.

## Edge caching / CDN

Static build output is served from the edge, not a single origin: Vercel replicates it across
its global edge network, and GitHub Pages does the same via its own CDN (the second deploy
target this app builds for).

Where to verify in code/config:

- `vercel.json` — `headers` rule gives content-hashed `_app/immutable/*` assets a 1-year
  immutable cache (`Cache-Control: public, max-age=31536000, immutable`); the HTML shell stays
  `must-revalidate` since it's what points at the current hashed filenames.
- `svelte.config.js` — `adapter-static` output is what both Vercel and GitHub Pages serve.

To verify live: `curl -sI https://sk-movies-fe.vercel.app/` — the `X-Vercel-Id` response header
(e.g. `fra1::...`) shows which edge region actually answered the request.

## Kubernetes deployment (OKE + Argo CD)

Besides Vercel / GitHub Pages, the app also runs as a container on an Oracle Cloud (OKE) Kubernetes cluster, deployed via GitOps.

- Live: http://movies.92.5.46.199.nip.io
- Manifests: [oke-gitops/sk-movies-fe](https://github.com/SergeyKharkovshchenko/oke-gitops/tree/main/sk-movies-fe)
- Pipeline: [.github/workflows/k8s-deploy.yml](.github/workflows/k8s-deploy.yml)
- Image: `ghcr.io/sergeykharkovshchenko/sk-movies-fe` (GitHub Container Registry)

### Delivery pipeline

```mermaid
flowchart LR
  A[push to main] --> B[GitHub Actions<br/>k8s-deploy.yml]
  B -->|build & push image| C[(GHCR)]
  B -->|commit new image tag| D[oke-gitops repo]
  D -->|watched by| E[Argo CD]
  E -->|apply manifests| F[OKE cluster]
  F -->|pull image| C
```

1. A push to `main` triggers `k8s-deploy.yml` on a GitHub-hosted `ubuntu-latest` runner.
2. It builds the static SvelteKit app (`BASE_PATH=''`), packs it into an `nginx:1.27-alpine` image (amd64 + arm64) and pushes it to GHCR tagged `latest` and `<commit-sha>`.
3. It rewrites the `image:` line in `oke-gitops/sk-movies-fe/deployment.yaml` to the new SHA and pushes.
4. Argo CD detects the change in `oke-gitops` and syncs the cluster to match Git.
5. The kubelet on the target nodes pulls the new image from GHCR; the Deployment rolls it out pod by pod (`maxUnavailable: 0`, so no downtime).

### Argo CD resource tree

| Resource              | Name                       | Runs where                                | Responsible for                                                                                                                                                 | Created by                                                                                             |
| --------------------- | -------------------------- | ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Application (Argo CD) | `sk-movies-fe`             | namespace `argocd`                        | Watches `oke-gitops/sk-movies-fe/` and keeps the cluster in sync with Git                                                                                       | Created once manually                                                                                  |
| Service               | `sk-movies-fe`             | namespace `default`, ClusterIP, port 80   | Stable in-cluster name/address for the pods; its endpoints list only _ready_ pods                                                                               | Argo CD (from `deployment.yaml`)                                                                       |
| Ingress               | `sk-movies-fe`             | Traefik, host `movies.92.5.46.199.nip.io` | Routes external HTTP traffic for this host to the Service                                                                                                       | Argo CD (from `deployment.yaml`)                                                                       |
| Deployment            | `sk-movies-fe`             | namespace `default`                       | Desired state: image, 2 replicas, RollingUpdate, readiness/liveness probes, spread across nodes                                                                 | Argo CD (from `deployment.yaml`)                                                                       |
| ReplicaSet            | `sk-movies-fe-<hash>`      | namespace `default`                       | Keeps exactly 2 pods of the current revision running. A new ReplicaSet is created per revision; old ones stay with 0 pods for rollback (`kubectl rollout undo`) | Deployment controller                                                                                  |
| Pod ×2                | `sk-movies-fe-<hash>-<id>` | OKE worker nodes                          | nginx container serving the static build on port 80                                                                                                             | ReplicaSet controller → kube-scheduler picks a node → kubelet pulls the image and starts the container |

### Request path: browser → pod

```mermaid
flowchart LR
  U[Browser] -->|DNS via nip.io| LB[92.5.46.199<br/>OCI Load Balancer]
  LB --> T[Traefik<br/>ingress controller]
  T -->|Ingress rule:<br/>host + path| S[Service sk-movies-fe<br/>ready endpoints]
  S --> P1[Pod 1 · nginx]
  S --> P2[Pod 2 · nginx]
```

1. **DNS** – `movies.92.5.46.199.nip.io` is a [nip.io](https://nip.io) wildcard name: it simply resolves to the IP embedded in it, `92.5.46.199`. No DNS records to manage.
2. **Load balancer** – the public IP belongs to the OCI Load Balancer that OKE provisioned for Traefik's `LoadBalancer` Service. It forwards port 80 to the Traefik pods on the worker nodes.
3. **Traefik** – the ingress controller reads the `Host` header and matches the `sk-movies-fe` Ingress rule (`movies.92.5.46.199.nip.io`, path `/`). The same IP also serves Argo CD at `argocd.92.5.46.199.nip.io` – only the host name differs.
4. **Service → Pod** – Traefik looks up the endpoints of the `sk-movies-fe` Service and sends the request to one of the _ready_ pod IPs. A pod failing its readiness probe is removed from the endpoints automatically, so traffic only reaches healthy pods.
5. **Pod** – nginx returns `index.html` and the content-hashed assets of the static SvelteKit build. From there the app runs in the browser; API calls go directly from the browser to `VITE_API_URL`, not through the cluster.

## Design system

Shared UI components live in their own project, `sk-design-system` (npm package `sk-movies-ui`), with a
separate repository and pipeline, so a change to a component never deploys this app by itself.

**Status:** the library is published on npm as [sk-movies-ui](https://www.npmjs.com/package/sk-movies-ui). This app does not use it yet.

| Need           | Service                                                | What it does                                           |
| -------------- | ------------------------------------------------------ | ------------------------------------------------------ |
| Component docs | [Storybook](https://storybook.js.org)                  | Every component and variant, with accessibility checks |
| Visual review  | [Chromatic](https://www.chromatic.com) (free tier)     | Screenshots each story and asks you to approve changes |
| Versioning     | [Changesets](https://github.com/changesets/changesets) | Version numbers and changelog from small notes in PRs  |
| Pipeline       | GitHub Actions                                         | Type check, build, Storybook build, release            |
| Registry       | [npm](https://www.npmjs.com) (public packages)         | Distributes the package                                |

### How it works, in simple words

Think of it as a shared box of UI building blocks (buttons, text fields, cards) that apps take from,
instead of each app drawing its own.

1. You change a block in the library and write one line saying what changed.
2. Robots check it: does it still build, and does it look different? Screenshots of anything that
   changed are shown to you to accept or reject.
3. You merge. A second pull request appears with the new version number and the list of changes.
4. You merge that one. The new version is published to npm, a public store for packages.
5. An app gets the new version only when it updates, so nothing in the app changes by surprise.

### Release process

1. Change a component on a branch and update its story.
2. Run `npm run changeset`: choose **patch** (fix), **minor** (new component or prop) or **major**
   (breaking change), and describe the change. CI fails a pull request that has no changeset.
3. Open the pull request. CI checks and builds; review the screenshots in Chromatic.
4. After the merge, a "Version Packages" pull request is opened with the new version and changelog.
5. Merging that pull request publishes the version to npm.

### Using it in this app

```bash
npm install sk-movies-ui
```

```svelte
<script lang="ts">
	import { Button } from 'sk-movies-ui';
	import 'sk-movies-ui/tokens.css';
</script>

<Button variant="primary">Save</Button>
```

The one-time setup (GitHub repository, Chromatic token, npm trusted publishing) is described in the
library's own README.
