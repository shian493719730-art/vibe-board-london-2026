import http from 'node:http';
import worker from '../dist/server/index.js';

const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('PORT must be an integer from 1 to 65535');
const server = http.createServer(async (incoming, outgoing) => {
  try {
    const method = incoming.method || 'GET';
    const chunks = [];
    let length = 0;
    for await (const chunk of incoming) {
      length += chunk.length;
      if (length > 262144) { outgoing.writeHead(413); outgoing.end('Request too large'); return; }
      chunks.push(chunk);
    }
    const request = new Request(new URL(incoming.url, `http://127.0.0.1:${port}`), {
      method,
      headers: incoming.headers,
      body: ['GET', 'HEAD'].includes(method) ? undefined : Buffer.concat(chunks),
    });
    const response = await worker.fetch(request, process.env);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if(response.body){for await (const chunk of response.body)outgoing.write(Buffer.from(chunk));}
    outgoing.end();
  } catch {
    outgoing.writeHead(500, { 'content-type': 'text/plain' });
    outgoing.end('The local server could not complete this request.');
  }
});
server.listen(port, '127.0.0.1', () => console.log(`Vibe Board: http://127.0.0.1:${port}`));
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => server.close(() => process.exit(0)));
