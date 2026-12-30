import test from "node:test";
import assert from "node:assert/strict";
import { listMetaPages } from "../meta";

const page = (id: string) => ({ id, name: `Page ${id}`, access_token: `page-token-${id}`, instagram_business_account: { id: `ig-${id}` } });
async function mockGraph(respond: (path: string, url: URL) => unknown, run: () => Promise<void>) {
  const previous = globalThis.fetch;
  const previousId = process.env.META_APP_ID;
  const previousSecret = process.env.META_APP_SECRET;
  process.env.META_APP_ID = "test-app";
  process.env.META_APP_SECRET = "test-secret";
  globalThis.fetch = (async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://graph.facebook.com");
    assert.equal(init?.method ?? "GET", "GET");
    const path = url.pathname.replace(/^\/v[\d.]+\//, "");
    if (path === "debug_token") {
      return Response.json({ data: { is_valid: true, app_id: "test-app" } });
    }
    assert.equal(new Headers(init?.headers).get("Authorization"), "Bearer private-user-token");
    assert.equal(url.searchParams.has("access_token"), false);
    return new Response(JSON.stringify(respond(url.pathname.replace(/^\/v[\d.]+\//, ""), url)));
  }) as typeof fetch;
  try { await run(); } finally {
    globalThis.fetch = previous;
    if (previousId === undefined) delete process.env.META_APP_ID; else process.env.META_APP_ID = previousId;
    if (previousSecret === undefined) delete process.env.META_APP_SECRET; else process.env.META_APP_SECRET = previousSecret;
  }
}
const granted = { data: [{ permission: "business_management", status: "granted" }] };

test("discovers business owned/shared Pages, paginates and deduplicates without following next hosts", async () => {
  const calls: string[] = [];
  await mockGraph((path, url) => {
    calls.push(path);
    if (path === "me/accounts") return url.searchParams.has("after") ? { data: [page("2")] } : { data: [page("1")], paging: { next: "https://evil.example/token", cursors: { after: "next" } } };
    if (path === "me/permissions") return granted;
    if (path === "me/businesses") return { data: [{ id: "10" }] };
    if (path === "10/owned_pages") return { data: [page("2"), page("3"), { id: "4", name: "No token" }] };
    if (path === "10/client_pages") return { data: [page("3"), page("5")] };
    throw Error(`Unexpected path ${path}`);
  }, async () => {
    const pages = await listMetaPages("private-user-token");
    assert.deepEqual(pages.map(p => p.id), ["1", "2", "3", "5"]);
    assert.equal(pages[2].instagram_business_account?.id, "ig-3");
    assert.equal(calls.filter(p => p === "me/accounts").length, 2);
  });
});

test("business fallback works with no direct Pages and skips only permission-denied edges", async () => {
  await mockGraph(path => {
    if (path === "me/accounts") return { data: [] };
    if (path === "me/permissions") return granted;
    if (path === "me/businesses") return { data: [{ id: "10" }] };
    if (path === "10/owned_pages") return { error: { code: 200, message: "Not authorized" } };
    if (path === "10/client_pages") return { data: [page("5")] };
    throw Error("Unexpected request");
  }, async () => assert.deepEqual((await listMetaPages("private-user-token")).map(p => p.id), ["5"]));
});

test("declined business permission preserves direct Page discovery", async () => {
  await mockGraph(path => {
    if (path === "me/accounts") return { data: [page("1")] };
    if (path === "me/permissions") return { data: [{ permission: "business_management", status: "declined" }] };
    throw Error("Must not query portfolios without grant");
  }, async () => assert.equal((await listMetaPages("private-user-token")).length, 1));
});

test("invalid/expired tokens and provider failures are not silently treated as no Pages", async () => {
  await mockGraph(path => {
    if (path === "me/accounts") return { data: [] };
    if (path === "me/permissions") return granted;
    if (path === "me/businesses") return { data: [{ id: "10" }] };
    return { error: { code: 190, message: "Invalid token" } };
  }, async () => { await assert.rejects(listMetaPages("private-user-token"), /Invalid token/); });
});

test("malformed and repeated pagination fails closed", async () => {
  await mockGraph(() => ({ data: [], paging: { next: "https://evil.example", cursors: { after: "repeat" } } }), async () => {
    await assert.rejects(listMetaPages("private-user-token"), /pagination cursor/);
  });
});

test("resolves only explicit Page targets for the same app when collections already contain a Page", async () => {
  const previous = globalThis.fetch;
  const appId = process.env.META_APP_ID, secret = process.env.META_APP_SECRET;
  process.env.META_APP_ID = "test-app"; process.env.META_APP_SECRET = "test-secret";
  const calls: string[] = [];
  globalThis.fetch = (async input => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v[\d.]+\//, ""); calls.push(path);
    const data = path === "debug_token" ? { data: { is_valid: true, app_id: "test-app", granular_scopes: [{ scope: "pages_show_list", target_ids: ["1", "123", "invalid/path"] }, { scope: "business_management", target_ids: ["999"] }] } }
      : path === "me/accounts" ? { data: [page("1")] } : path === "123" ? page("123") : { data: [] };
    return new Response(JSON.stringify(data));
  }) as typeof fetch;
  try {
    assert.deepEqual((await listMetaPages("private-user-token")).map(p => p.id), ["1", "123"]);
    assert.equal(calls.includes("1"), false);
    assert.equal(calls.includes("999"), false);
    assert.equal(calls.includes("invalid/path"), false);
  } finally {
    globalThis.fetch = previous;
    if (appId === undefined) delete process.env.META_APP_ID; else process.env.META_APP_ID = appId;
    if (secret === undefined) delete process.env.META_APP_SECRET; else process.env.META_APP_SECRET = secret;
  }
});

test("rejects a granular grant from another app before querying any Page", async () => {
  const previous = globalThis.fetch;
  const appId = process.env.META_APP_ID, secret = process.env.META_APP_SECRET;
  process.env.META_APP_ID = "expected"; process.env.META_APP_SECRET = "test-secret";
  globalThis.fetch = (async input => {
    const url = new URL(String(input));
    const path = url.pathname.replace(/^\/v[\d.]+\//, "");
    assert.ok(["me/accounts", "me/permissions", "debug_token"].includes(path));
    return new Response(JSON.stringify(path === "debug_token" ? { data: { is_valid: true, app_id: "different", granular_scopes: [{ scope: "pages_show_list", target_ids: ["123"] }] } } : { data: [] }));
  }) as typeof fetch;
  try { await assert.rejects(listMetaPages("private-user-token"), /invalid for this app/); }
  finally {
    globalThis.fetch = previous;
    if (appId === undefined) delete process.env.META_APP_ID; else process.env.META_APP_ID = appId;
    if (secret === undefined) delete process.env.META_APP_SECRET; else process.env.META_APP_SECRET = secret;
  }
});
