import * as k8s from '@kubernetes/client-node';

const GROUP = 'stable.dwk';
const VERSION = 'v1';
const PLURAL = 'dummysites';

interface DummySite extends k8s.KubernetesObject {
  spec: {
    website_url: string;
  };
}

const kc = new k8s.KubeConfig();
kc.loadFromDefault(); // inside the cluster: the ServiceAccount token

const appsApi = kc.makeApiClient(k8s.AppsV1Api);
const coreApi = kc.makeApiClient(k8s.CoreV1Api);
const networkingApi = kc.makeApiClient(k8s.NetworkingV1Api);
const customApi = kc.makeApiClient(k8s.CustomObjectsApi);

const isAlreadyExists = (err: unknown): boolean =>
  (err as { code?: number }).code === 409;

// Owner reference: deleting the DummySite makes the garbage collector delete everything below
const ownerReference = (site: DummySite): k8s.V1OwnerReference => ({
  apiVersion: `${GROUP}/${VERSION}`,
  kind: 'DummySite',
  name: site.metadata!.name!,
  uid: site.metadata!.uid!,
  controller: true,
  blockOwnerDeletion: true,
});

const deploymentFor = (site: DummySite, name: string): k8s.V1Deployment => ({
  apiVersion: 'apps/v1',
  kind: 'Deployment',
  metadata: { name, labels: { app: name }, ownerReferences: [ownerReference(site)] },
  spec: {
    replicas: 1,
    selector: { matchLabels: { app: name } },
    template: {
      metadata: { labels: { app: name } },
      spec: {
        volumes: [{ name: 'site', emptyDir: {} }],
        // The init container downloads the page, nginx serves the downloaded copy
        initContainers: [
          {
            name: 'fetch',
            image: 'curlimages/curl:8.11.1',
            env: [{ name: 'WEBSITE_URL', value: site.spec.website_url }],
            command: [
              'sh',
              '-c',
              'curl -fsSL -A "DummySite/1.0" -o /site/index.html "$WEBSITE_URL"',
            ],
            volumeMounts: [{ name: 'site', mountPath: '/site' }],
          },
        ],
        containers: [
          {
            name: 'nginx',
            image: 'nginx:1.27-alpine',
            ports: [{ containerPort: 80 }],
            volumeMounts: [{ name: 'site', mountPath: '/usr/share/nginx/html' }],
          },
        ],
      },
    },
  },
});

const serviceFor = (site: DummySite, name: string): k8s.V1Service => ({
  apiVersion: 'v1',
  kind: 'Service',
  metadata: { name, ownerReferences: [ownerReference(site)] },
  spec: {
    type: 'ClusterIP',
    selector: { app: name },
    ports: [{ port: 80, targetPort: 80 }],
  },
});

// Host-based routing: <name>.localhost (browsers resolve *.localhost to 127.0.0.1)
const ingressFor = (site: DummySite, name: string): k8s.V1Ingress => ({
  apiVersion: 'networking.k8s.io/v1',
  kind: 'Ingress',
  metadata: { name, ownerReferences: [ownerReference(site)] },
  spec: {
    rules: [
      {
        host: `${site.metadata!.name}.localhost`,
        http: {
          paths: [
            {
              path: '/',
              pathType: 'Prefix',
              backend: { service: { name, port: { number: 80 } } },
            },
          ],
        },
      },
    ],
  },
});

const reconcile = async (site: DummySite): Promise<void> => {
  const namespace = site.metadata!.namespace ?? 'default';
  const name = `dummysite-${site.metadata!.name}`;
  console.log(`Reconciling ${namespace}/${site.metadata!.name} -> ${site.spec.website_url}`);

  // Deployment: create, or replace when it exists (website_url may have changed)
  const deployment = deploymentFor(site, name);
  try {
    await appsApi.createNamespacedDeployment({ namespace, body: deployment });
    console.log(`  created deployment ${name}`);
  } catch (err) {
    if (!isAlreadyExists(err)) throw err;
    await appsApi.replaceNamespacedDeployment({ name, namespace, body: deployment });
    console.log(`  updated deployment ${name}`);
  }

  // Service and Ingress do not depend on the URL, so creating them once is enough
  try {
    await coreApi.createNamespacedService({ namespace, body: serviceFor(site, name) });
    console.log(`  created service ${name}`);
  } catch (err) {
    if (!isAlreadyExists(err)) throw err;
  }

  try {
    await networkingApi.createNamespacedIngress({ namespace, body: ingressFor(site, name) });
    console.log(`  created ingress ${name} (http://${site.metadata!.name}.localhost)`);
  } catch (err) {
    if (!isAlreadyExists(err)) throw err;
  }
};

const handle = (site: DummySite): void => {
  reconcile(site).catch((err) =>
    console.error(`Reconcile of ${site.metadata?.name} failed:`, err),
  );
};

const listFn = () =>
  customApi.listClusterCustomObject({
    group: GROUP,
    version: VERSION,
    plural: PLURAL,
  }) as Promise<k8s.KubernetesListObject<DummySite>>;

const informer = k8s.makeInformer<DummySite>(
  kc,
  `/apis/${GROUP}/${VERSION}/${PLURAL}`,
  listFn,
);

informer.on(k8s.ADD, handle);
informer.on(k8s.UPDATE, handle);
informer.on(k8s.DELETE, (site) =>
  console.log(`DummySite ${site.metadata?.name} deleted, owned resources are garbage collected`),
);
informer.on(k8s.ERROR, (err) => {
  console.error('Watch error, restarting in 5s:', err);
  setTimeout(() => informer.start(), 5000);
});

await informer.start();
console.log('DummySite controller started, watching', `${GROUP}/${VERSION} ${PLURAL}`);
