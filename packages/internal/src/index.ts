import express from 'express';

const app = express();
const port = Number(process.env.PORT ?? 9000);

app.get('/health', (_req, res) => {
  res.json({ status: 'ok', service: 'tessera-internal' });
});

app.get('/metadata', (_req, res) => {
  res.json({
    service: 'tessera-internal-metadata',
    environment: 'classroom-internal',
    region: 'campus-east-1',
    internalOnly: true,
  });
});

app.listen(port, '0.0.0.0', () => {
  console.log(`tessera-internal listening on 0.0.0.0:${port}`);
});
