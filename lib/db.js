// Storage layer: Upstash Redis in production, in-memory Map in local dev.
// All values are stored as JSON strings.
import { Redis } from '@upstash/redis';

const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;

function memoryStore() {
  const g = globalThis;
  g.__mem ??= new Map();
  const m = g.__mem;
  const h = (k) => { if (!m.has(k)) m.set(k, new Map()); return m.get(k); };
  return {
    async get(k) { return m.has(k) ? m.get(k) : null; },
    async set(k, v) { m.set(k, v); },
    async del(k) { m.delete(k); },
    async hget(k, f) { return h(k).get(f) ?? null; },
    async hset(k, obj) { for (const [f, v] of Object.entries(obj)) h(k).set(f, v); },
    async hdel(k, f) { h(k).delete(f); },
    async hgetall(k) { return Object.fromEntries(h(k)); },
  };
}

function redisStore() {
  const r = new Redis({ url, token, automaticDeserialization: false });
  return {
    get: (k) => r.get(k),
    set: (k, v) => r.set(k, v),
    del: (k) => r.del(k),
    hget: (k, f) => r.hget(k, f),
    hset: (k, obj) => r.hset(k, obj),
    hdel: (k, f) => r.hdel(k, f),
    // With automaticDeserialization off, HGETALL comes back as a flat [field, value, ...] array.
    hgetall: async (k) => {
      const res = await r.hgetall(k);
      if (!res) return {};
      if (!Array.isArray(res)) return res;
      const o = {};
      for (let i = 0; i < res.length; i += 2) o[res[i]] = res[i + 1];
      return o;
    },
  };
}

const raw = url && token ? redisStore() : memoryStore();
const P = 'fm:'; // key prefix

const parse = (s) => (s == null ? null : typeof s === 'string' ? JSON.parse(s) : s);
const parseAll = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, parse(v)]));

export const db = {
  async getJSON(k) { return parse(await raw.get(P + k)); },
  async setJSON(k, v) { await raw.set(P + k, JSON.stringify(v)); },
  async del(k) { await raw.del(P + k); },
  async hgetJSON(k, f) { return parse(await raw.hget(P + k, f)); },
  async hsetJSON(k, f, v) { await raw.hset(P + k, { [f]: JSON.stringify(v) }); },
  async hdel(k, f) { await raw.hdel(P + k, f); },
  async hgetallJSON(k) { return parseAll(await raw.hgetall(P + k)); },
  // raw string values (photos)
  async getRaw(k) { return raw.get(P + k); },
  async setRaw(k, v) { await raw.set(P + k, v); },
};

export const usingMemory = !(url && token);
