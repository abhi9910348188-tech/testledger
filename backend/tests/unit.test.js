import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeDeep, sanitizeString } from '../src/utils/sanitize.js';
import { can, permissionsFor } from '../src/config/permissions.js';

test('sanitizeString strips tags but keeps normal comparison text', () => {
  assert.equal(sanitizeString('qty < 5 and a > b'), 'qty < 5 and a > b');
  assert.equal(sanitizeString('Hello <script>alert(1)</script>world'), 'Hello world');
  assert.equal(sanitizeString('<img src=x onerror=alert(1)>pic'), 'pic');
  // nested trick: whatever survives must not contain a working script tag
  assert.doesNotMatch(sanitizeString('<scr<script>ipt>alert(1)</script>'), /<script/i);
});

test('sanitizeDeep drops prototype pollution keys', () => {
  const out = sanitizeDeep(JSON.parse('{"a":"<b>x</b>","__proto__":{"admin":true},"nested":[{"t":"<i>y</i>"}]}'));
  assert.deepEqual(out, { a: 'x', nested: [{ t: 'y' }] });
  assert.equal({}.admin, undefined);
});

test('permission matrix matches the assignment', () => {
  assert.ok(can('admin', 'users:manage'));
  assert.ok(!can('test-lead', 'users:manage'));
  assert.ok(can('test-lead', 'testcases:write'));
  assert.ok(!can('tester', 'testcases:write'));
  assert.ok(can('tester', 'executions:run'));
  assert.ok(!can('read-only', 'executions:run'));
  assert.ok(can('read-only', 'analytics:view'));
  assert.deepEqual(
    permissionsFor('read-only').filter((p) => !p.endsWith(':view')),
    [],
    'read-only should only have view permissions',
  );
});
