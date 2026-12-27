import { describe, expect, test } from "bun:test"
import worker from "../src/server/worker.ts"
import type { Env } from "../src/server/secrets.ts"

// A fake secrets service behind the SECRETS binding: records calls, answers by path.
const fakeEnv = (routes: Record<string, (req: Request) => Response>) => {
  const calls: Request[] = []
  const env: Env = {
    ASSETS: { fetch: async () => new Response("<html>shell</html>") },
    SECRETS: {
      fetch: async (input) => {
        const req = input instanceof Request ? input : new Request(input)
        calls.push(req)
        const url = new URL(req.url)
        const handler = routes[`${req.method} ${url.pathname}${url.search}`] ?? routes[`${req.method} ${url.pathname}`]
        return handler ? handler(req) : Response.json({ error: "no route" }, { status: 404 })
      }
    },
    SECRETS_URL: "https://secrets.test",
    APP_URL: "https://vault.test"
  }
  return { env, calls }
}

const call = (env: Env, method: string, path: string, opts: { cookie?: string; body?: unknown } = {}) =>
  worker.fetch(
    new Request(`https://vault.test${path}`, {
      method,
      redirect: "manual",
      headers: {
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
        ...(opts.body === undefined ? {} : { "content-type": "application/json" })
      },
      body: opts.body === undefined ? null : JSON.stringify(opts.body)
    }),
    env
  )

const me = { id: "s1", name: "vault (web)", kind: "session", email: "madsnyl@gmail.com", projects: ["*"], canWrite: true, expiresAt: null }

describe("api", () => {
  test("without a session cookie: 401 NotLoggedIn, no call to secrets", async () => {
    const { env, calls } = fakeEnv({})
    const res = await call(env, "GET", "/api/me")
    expect(res.status).toBe(401)
    expect(((await res.json()) as { _tag: string })._tag).toBe("NotLoggedIn")
    expect(calls).toHaveLength(0)
  })

  test("forwards the cookie's token as a bearer token and decodes the result", async () => {
    const { env, calls } = fakeEnv({ "GET /v1/whoami": () => Response.json(me) })
    const res = await call(env, "GET", "/api/me", { cookie: "vault_session=sec_abc" })
    expect(res.status).toBe(200)
    expect(await res.json()).toEqual(me)
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer sec_abc")
  })

  test("accepts a bearer token (the iPhone app) as well as the cookie", async () => {
    const { env, calls } = fakeEnv({ "GET /v1/whoami": () => Response.json(me) })
    const res = await worker.fetch(new Request("https://vault.test/api/me", { headers: { authorization: "Bearer sec_app" } }), env)
    expect(res.status).toBe(200)
    expect(calls[0]!.headers.get("authorization")).toBe("Bearer sec_app")
  })

  test("maps secrets-service statuses onto typed errors", async () => {
    const { env } = fakeEnv({
      "GET /v1/secrets/infra/A": () => Response.json({ error: "Token 'ci' cannot read project 'infra'" }, { status: 403 }),
      "GET /v1/whoami": () => Response.json({ error: "expired" }, { status: 401 })
    })
    const denied = await call(env, "GET", "/api/projects/infra/secrets/A", { cookie: "vault_session=t" })
    expect(denied.status).toBe(403)
    expect(await denied.json()).toMatchObject({ _tag: "Denied", message: "Token 'ci' cannot read project 'infra'" })
    const expired = await call(env, "GET", "/api/me", { cookie: "vault_session=t" })
    expect(expired.status).toBe(401)
  })

  test("set and list secrets", async () => {
    const { env, calls } = fakeEnv({
      "PUT /v1/secrets/infra/API_KEY": () => Response.json({ ok: true }),
      "GET /v1/secrets/infra": () => Response.json({ secrets: [{ name: "API_KEY", updatedAt: 1, updatedBy: "me" }] })
    })
    const put = await call(env, "PUT", "/api/projects/infra/secrets/API_KEY", { cookie: "vault_session=t", body: { value: "v" } })
    expect(put.status).toBe(204)
    expect(await calls[0]!.json()).toEqual({ value: "v" })
    const list = await call(env, "GET", "/api/projects/infra/secrets", { cookie: "vault_session=t" })
    expect(await list.json()).toEqual([{ name: "API_KEY", updatedAt: 1, updatedBy: "me" }])
  })
})

describe("login", () => {
  test("login redirects to the secrets service with a return URL and sets a state cookie", async () => {
    const { env } = fakeEnv({})
    const res = await call(env, "GET", "/auth/login")
    expect(res.status).toBe(302)
    const to = new URL(res.headers.get("location")!)
    expect(to.origin + to.pathname).toBe("https://secrets.test/auth/login")
    expect(to.searchParams.get("return")).toBe("https://vault.test/auth/callback")
    const state = to.searchParams.get("state")!
    expect(res.headers.get("set-cookie")).toContain(`vault_login_state=${state}`)
    expect(res.headers.get("set-cookie")).toContain("HttpOnly")
  })

  test("callback with matching state exchanges the code and sets the session cookie", async () => {
    const { env, calls } = fakeEnv({ "POST /auth/exchange": () => Response.json({ id: "x", token: "sec_new" }) })
    const res = await call(env, "GET", "/auth/callback?code=c1&state=s1", { cookie: "vault_login_state=s1" })
    expect(res.status).toBe(302)
    expect(res.headers.get("location")).toBe("/")
    const cookies = res.headers.getSetCookie().join("\n")
    expect(cookies).toContain("vault_session=sec_new")
    expect(cookies).toContain("HttpOnly")
    expect(await calls[0]!.json()).toMatchObject({ code: "c1", ttlDays: 7 })
  })

  test("callback with a mismatched state is refused", async () => {
    const { env, calls } = fakeEnv({})
    const res = await call(env, "GET", "/auth/callback?code=c1&state=evil", { cookie: "vault_login_state=s1" })
    expect(res.status).toBe(400)
    expect(calls).toHaveLength(0)
  })

  test("other paths serve the app shell", async () => {
    const { env } = fakeEnv({})
    expect(await (await call(env, "GET", "/p/infra")).text()).toContain("shell")
  })
})
