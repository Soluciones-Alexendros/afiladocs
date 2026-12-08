import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { EasyVerifactuAdapter } from "@/lib/verifactu/easyverifactu";

const ENV = {
  EASYVERIFACTU_API_URL: "https://verifactu.test/api",
  EASYVERIFACTU_API_KEY: "test-key",
};

const INVOICE = {
  orderId: "order-1",
  userId: "user-1",
  productId: "prod-1",
  amountCents: 4900,
  currency: "eur",
  issuedAt: new Date("2026-01-15T10:00:00.000Z"),
  customerNif: "12345678Z",
};

describe("EasyVerifactuAdapter", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", vi.fn());
    process.env.EASYVERIFACTU_API_URL = ENV.EASYVERIFACTU_API_URL;
    process.env.EASYVERIFACTU_API_KEY = ENV.EASYVERIFACTU_API_KEY;
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EASYVERIFACTU_API_URL;
    delete process.env.EASYVERIFACTU_API_KEY;
  });

  it("lanza si falta la URL o la API key", () => {
    delete process.env.EASYVERIFACTU_API_URL;
    expect(() => new EasyVerifactuAdapter()).toThrow(/must be configured/);

    process.env.EASYVERIFACTU_API_URL = ENV.EASYVERIFACTU_API_URL;
    delete process.env.EASYVERIFACTU_API_KEY;
    expect(() => new EasyVerifactuAdapter()).toThrow(/must be configured/);
  });

  it("createInvoice envía payload y devuelve el resultado", async () => {
    const result = {
      invoiceId: "inv-1",
      qrCode: "qr",
      csvSignature: "csv",
      chainHash: "hash",
    };
    vi.mocked(fetch).mockResolvedValue(
      new Response(JSON.stringify(result), { status: 201 }),
    );

    const adapter = new EasyVerifactuAdapter();
    await expect(adapter.createInvoice(INVOICE)).resolves.toEqual(result);

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("https://verifactu.test/api/invoices");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({
      Authorization: "Bearer test-key",
      "Content-Type": "application/json",
    });
    expect(JSON.parse(String(init?.body))).toEqual({
      ...INVOICE,
      issuedAt: "2026-01-15T10:00:00.000Z",
    });
  });

  it("createInvoice propaga el cuerpo de error", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("boom", { status: 422 }));

    const adapter = new EasyVerifactuAdapter();
    await expect(adapter.createInvoice(INVOICE)).rejects.toThrow(
      "EasyVerifactu createInvoice failed (422): boom",
    );
  });

  it("cancelInvoice hace POST y no devuelve cuerpo", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(null, { status: 204 }));

    const adapter = new EasyVerifactuAdapter();
    await expect(adapter.cancelInvoice("inv-1")).resolves.toBeUndefined();

    const [url, init] = vi.mocked(fetch).mock.calls[0];
    expect(url).toBe("https://verifactu.test/api/invoices/inv-1/cancel");
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ Authorization: "Bearer test-key" });
  });

  it("cancelInvoice propaga el cuerpo de error", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("nope", { status: 500 }));

    const adapter = new EasyVerifactuAdapter();
    await expect(adapter.cancelInvoice("inv-1")).rejects.toThrow(
      "EasyVerifactu cancelInvoice failed (500): nope",
    );
  });

  it("getStatus devuelve estado y último error", async () => {
    vi.mocked(fetch).mockResolvedValue(
      new Response(
        JSON.stringify({ status: "rejected", lastError: "bad nif" }),
        {
          status: 200,
        },
      ),
    );

    const adapter = new EasyVerifactuAdapter();
    await expect(adapter.getStatus("inv-1")).resolves.toEqual({
      status: "rejected",
      lastError: "bad nif",
    });
    expect(vi.mocked(fetch).mock.calls[0][0]).toBe(
      "https://verifactu.test/api/invoices/inv-1",
    );
  });

  it("getStatus propaga el cuerpo de error", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response("gone", { status: 404 }));

    const adapter = new EasyVerifactuAdapter();
    await expect(adapter.getStatus("inv-1")).rejects.toThrow(
      "EasyVerifactu getStatus failed (404): gone",
    );
  });
});
