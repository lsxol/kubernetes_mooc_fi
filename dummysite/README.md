# DummySite

A custom resource and its controller. You create a `DummySite` with a URL, and the controller serves a copy of that page inside the cluster.

```yaml
apiVersion: stable.dwk/v1
kind: DummySite
metadata:
  name: example
spec:
  website_url: https://example.com/
```

The controller is written in TypeScript with [`@kubernetes/client-node`](https://github.com/kubernetes-client/javascript).

## How it works

An informer lists all DummySites and then watches them. For every DummySite that is added or changed, the controller creates three objects named `dummysite-<name>` in the DummySite's namespace:

- a Deployment whose init container downloads the page with `curl` into an `emptyDir`, and an nginx container that serves it
- a ClusterIP Service in front of it
- an Ingress for the host `<name>.localhost`

If `website_url` changes, the controller replaces the Deployment, so the pod starts again and downloads the new page. The Service and the Ingress don't depend on the URL and are only created once.

All three objects have an `ownerReference` to their DummySite. Deleting the DummySite makes the garbage collector delete them, so the controller doesn't have to handle deletion at all.

Only the HTML is copied. Styles, scripts and images with relative paths point at the copy, where they don't exist, so a page like https://en.wikipedia.org/wiki/Kubernetes loses its CSS. Absolute links still load from the original site.

## Manifests

- `manifests/crd.yaml` is the CustomResourceDefinition `dummysites.stable.dwk`, with the required string field `spec.website_url`
- `manifests/rbac.yaml` has the ServiceAccount `dummysite-controller`, a ClusterRole that lets it watch DummySites and create Deployments, Services and Ingresses, and the ClusterRoleBinding between them
- `manifests/deployment.yaml` is the controller itself, running as that ServiceAccount
- `manifests/dummysite.yaml` has two test sites, `example` (https://example.com/) and `kubernetes-wiki` (https://en.wikipedia.org/wiki/Kubernetes)

## Running it

A k3d cluster with the load balancer's port 80 published on 8081. Binding the API to `127.0.0.1` avoids the kubeconfig pointing at `host.docker.internal`, which Windows may not reach:

```bash
k3d cluster create dummysite --api-port 127.0.0.1:6550 -p 8081:80@loadbalancer --agents 2
```

The image is `lsxol/dummysite-controller:latest` on Docker Hub. To build it yourself:

```bash
docker build -t lsxol/dummysite-controller:latest .
docker push lsxol/dummysite-controller:latest
```

Then the CRD, the role, account and binding, the controller and a DummySite, in this order:

```bash
kubectl apply -f manifests/crd.yaml
kubectl apply -f manifests/rbac.yaml
kubectl apply -f manifests/deployment.yaml
kubectl apply -f manifests/dummysite.yaml
```

The controller logs every object it creates:

```bash
kubectl logs -f deployment/dummysite-controller
kubectl get dummysites,deployments,services,ingresses
```

The copies are at http://example.localhost:8081 and http://kubernetes-wiki.localhost:8081. Browsers resolve every `*.localhost` name to `127.0.0.1`, so nothing has to go into the hosts file.

## Local development

```bash
npm install
npm run build
npm start
```

Outside the cluster the controller uses your current kubeconfig context.
