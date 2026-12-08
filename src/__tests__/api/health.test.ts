import { describe, it, expect, afterEach } from "vitest";
import { GET, dynamic, runtime } from "@/app/api/health/route";

describe("GET /api/health", () => {
  const originalVersion = process.env.NEXT_PUBLIC_APP_VERSION;

  afterEach(() => {
    if (originalVersion === undefined)
      delete process.env.NEXT_PUBLIC_APP_VERSION;
    else process.env.NEXT_PUBLIC_APP_VERSION = originalVersion;
  });

  it("responde ok con timestamp ISO y versión configurada", async () => {
    process.env.NEXT_PUBLIC_APP_VERSION = "1.2.3";

    const res = GET();
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.status).toBe("ok");
    expect(body.version).toBe("1.2.3");
    expect(Number.isNaN(Date.parse(body.ts))).toBe(false);
  });

  it('usa "unknown" si no hay versión en el entorno', async () => {
    delete process.env.NEXT_PUBLIC_APP_VERSION;

    const body = await GET().json();

    expect(body.version).toBe("unknown");
  });

  it("expone runtime nodejs y render dinámico", () => {
    expect(runtime).toBe("nodejs");
    expect(dynamic).toBe("force-dynamic");
  });
});
