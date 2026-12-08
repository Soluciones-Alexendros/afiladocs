import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const envState = vi.hoisted(() => ({ n8nContactWebhook: "" }));

vi.mock("@/lib/rate-limit", () => ({
  contactRateLimit: null,
  checkoutRateLimit: null,
  getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
  applyRateLimit: vi.fn().mockResolvedValue({ limited: false }),
}));

vi.mock("@/lib/env", () => ({
  serverEnv: {
    get n8nContactWebhook() {
      return envState.n8nContactWebhook;
    },
    resendFromEmail: "noreply@afiladocs.com",
  },
  publicEnv: { siteUrl: "http://localhost:3000" },
}));

function makeRequest(
  body: Record<string, unknown>,
  headers: Record<string, string> = {},
) {
  return new Request("http://localhost/api/contact", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-forwarded-for": "127.0.0.1",
      ...headers,
    },
    body: JSON.stringify(body),
  });
}

describe("POST /api/contact", () => {
  beforeEach(() => {
    vi.resetModules();
    envState.n8nContactWebhook = "";
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const VALID_BODY = {
    name: "Test User",
    email: "test@example.com",
    case_type: "Consulta",
    message: "Necesito asesoramiento sobre protección de datos",
    rgpd_accepted: true,
  };

  it("devuelve 200 con un payload válido y sin webhook configurado", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const { POST } = await import("@/app/api/contact/route");

    const res = await POST(makeRequest(VALID_BODY));

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ success: true });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reenvía el formulario a n8n cuando el webhook está configurado", async () => {
    envState.n8nContactWebhook = "https://n8n.test/webhook/contact";
    const fetchSpy = vi
      .fn()
      .mockResolvedValue(new Response(null, { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const { POST } = await import("@/app/api/contact/route");

    const res = await POST(makeRequest(VALID_BODY));

    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe("https://n8n.test/webhook/contact");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toMatchObject({
      name: VALID_BODY.name,
      email: VALID_BODY.email,
      message: VALID_BODY.message,
      rgpd_accepted: true,
    });
  });

  it("responde 200 y registra el fallo si el webhook de n8n lanza", async () => {
    envState.n8nContactWebhook = "https://n8n.test/webhook/contact";
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("timeout")));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { POST } = await import("@/app/api/contact/route");

    const res = await POST(makeRequest(VALID_BODY));

    expect(res.status).toBe(200);
    expect(errorSpy).toHaveBeenCalledTimes(1);
    expect(String(errorSpy.mock.calls[0][0])).toContain("n8n.webhook.failed");
  });

  it("devuelve 403 si el Origin no está permitido", async () => {
    const { POST } = await import("@/app/api/contact/route");

    const req = {
      headers: new Headers({
        origin: "https://evil.test",
        "x-forwarded-for": "127.0.0.1",
      }),
      json: async () => VALID_BODY,
    } as unknown as Request;
    const res = await POST(req);

    expect(res.status).toBe(403);
    await expect(res.json()).resolves.toEqual({ error: "Forbidden" });
  });

  it("devuelve 500 si el cuerpo no es JSON válido", async () => {
    const { POST } = await import("@/app/api/contact/route");

    const req = new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "not-json",
    });
    const res = await POST(req);

    expect(res.status).toBe(500);
  });

  it("returns 400 when rgpd_accepted is false", async () => {
    const { POST } = await import("@/app/api/contact/route");
    const req = makeRequest({
      name: "Test User",
      email: "test@example.com",
      case_type: "Consulta",
      message: "Hello",
      rgpd_accepted: false,
    });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 400 when required fields are missing", async () => {
    const { POST } = await import("@/app/api/contact/route");
    const req = makeRequest({ name: "Test" });
    const res = await POST(req);
    expect(res.status).toBe(400);
  });

  it("returns 429 when rate limit is exceeded", async () => {
    vi.doMock("@/lib/rate-limit", () => ({
      contactRateLimit: {},
      checkoutRateLimit: null,
      getClientIp: vi.fn().mockReturnValue("127.0.0.1"),
      applyRateLimit: vi
        .fn()
        .mockResolvedValue({ limited: true, reset: Date.now() + 60000 }),
    }));
    vi.resetModules();
    const { POST } = await import("@/app/api/contact/route");
    const req = makeRequest({
      name: "Test User",
      email: "test@example.com",
      case_type: "Consulta",
      message: "Hello",
      rgpd_accepted: true,
    });
    const res = await POST(req);
    expect(res.status).toBe(429);
  });
});
