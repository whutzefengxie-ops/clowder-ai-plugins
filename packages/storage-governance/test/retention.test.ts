import assert from 'node:assert/strict';
import test from 'node:test';
import plugin from '../src/index.js';

test('retention forwards only the current owner request and its original bytes', async () => {
  const calls: [string | undefined, number | undefined][] = [];
  let configuredDays: number | undefined;
  const active = plugin.create().start({
    pluginInstanceId: 'fixture',
    config: { async get() { return configuredDays; } },
    worktreeRetention: {
      async request(body, days) {
        calls.push([body, days]);
        return { items: [] };
      },
    },
  });
  const handle = active.actions['storage-governance.retention'];
  const owner = {
    kind: 'owner-http-request' as const,
    pluginInstanceId: 'fixture',
    userId: 'owner',
    operation: 'read' as const,
    assertCurrent: async () => {},
  };
  assert.equal(
    (await handle({ request: { method: 'GET' } }, undefined, owner)).status,
    200,
  );
  assert.equal(
    (
      await handle(
        { request: { method: 'POST', body: { action: 'purge' } } },
        undefined,
        { ...owner, operation: 'write' },
      )
    ).status,
    400,
  );
  const raw = '{"action":"restore","id":"id"}';
  configuredDays = 10;
  assert.equal(
    (
      await handle(
        {
          request: {
            method: 'POST',
            rawBody: Buffer.from(raw),
            body: { action: 'purge' },
          },
        },
        undefined,
        { ...owner, operation: 'write' },
      )
    ).status,
    200,
  );
  assert.equal(
    (
      await handle({ request: { method: 'GET' } }, undefined, {
        ...owner,
        pluginInstanceId: 'other',
      })
    ).status,
    403,
  );
  configuredDays = 6;
  assert.equal((await handle({ request: { method: 'GET' } }, undefined, owner)).status, 400);
  assert.deepEqual(calls, [[undefined, 7], [raw, 10]]);
  const old = plugin.create().start({ pluginInstanceId: 'fixture' }).actions[
    'storage-governance.retention'
  ];
  assert.deepEqual(
    JSON.parse(
      (await old({ request: { method: 'GET' } }, undefined, owner)).body,
    ),
    { state: 'unavailable' },
  );
});
