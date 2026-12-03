import { createServer } from 'node:http';

const port = Number(process.env.PORT ?? 8080);
const greeting = process.env.GREETING ?? 'hello';
const version = process.env.VERSION ?? 'v1';

createServer((req, res) => {
  if (req.url === '/healthz') {
    res.writeHead(200).end('ok');
    return;
  }
  res.writeHead(200, { 'Content-Type': 'text/plain' }).end(`${greeting} from ${version}`);
}).listen(port, () => console.log(`greeter ${version} listening on ${port}`));
