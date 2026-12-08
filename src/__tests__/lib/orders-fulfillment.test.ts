import { describe, it, expect, vi, beforeEach } from "vitest";

const {
  findUniqueProduct,
  dispatchByProductKind,
  notifyOpsError,
  safeSendEmail,
  logEvent,
} = vi.hoisted(() => ({
  findUniqueProduct: vi.fn(),
  dispatchByProductKind: vi.fn(),
  notifyOpsError: vi.fn(),
  safeSendEmail: vi.fn(),
  logEvent: { info: vi.fn(), error: vi.fn() },
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: { products: { findUnique: findUniqueProduct } },
}));

vi.mock("@/lib/orders/dispatch", () => ({ dispatchByProductKind }));
vi.mock("@/lib/alerts/notify-ops", () => ({ notifyOpsError }));
vi.mock("@/lib/email/send", () => ({ safeSendEmail }));
vi.mock("@/lib/log/structured", () => ({ logEvent }));
vi.mock("@/lib/env", () => ({
  publicEnv: { siteUrl: "https://afiladocs.test" },
}));
vi.mock("@/emails/template-download-ready", () => ({
  TemplateDownloadReady: () => null,
}));

import { fulfillOrderFromSession } from "@/lib/orders/fulfillment";

type Order = Parameters<typeof fulfillOrderFromSession>[0];
type Product = {
  sku: string;
  title: string;
  delivery_mode: string;
};

const ORDER = {
  id: "order-1",
  user_id: "user-1",
  product_sku: "AFD-RGPD-001",
  user: { full_name: "Ana Pérez" },
} as unknown as Order;

const PRODUCT = {
  sku: "AFD-RGPD-001",
  title: "Registro RGPD",
  delivery_mode: "download_after_payment",
} as unknown as Product;

describe("fulfillOrderFromSession", () => {
  beforeEach(() => {
    findUniqueProduct.mockReset().mockResolvedValue(PRODUCT);
    dispatchByProductKind.mockReset();
    notifyOpsError.mockReset();
    safeSendEmail.mockReset().mockResolvedValue(undefined);
    logEvent.info.mockReset();
    logEvent.error.mockReset();
  });

  it("sale sin efecto si el pedido no tiene SKU", async () => {
    await fulfillOrderFromSession(
      { ...ORDER, product_sku: null } as Order,
      "a@b.test",
    );
    expect(findUniqueProduct).not.toHaveBeenCalled();
    expect(dispatchByProductKind).not.toHaveBeenCalled();
  });

  it("registra error y no despacha si el producto no existe", async () => {
    findUniqueProduct.mockResolvedValue(null);

    await fulfillOrderFromSession(ORDER, "a@b.test");

    expect(logEvent.error).toHaveBeenCalledWith("dispatch.product_not_found", {
      orderId: "order-1",
      productSku: "AFD-RGPD-001",
    });
    expect(dispatchByProductKind).not.toHaveBeenCalled();
    expect(safeSendEmail).not.toHaveBeenCalled();
  });

  it("envía email de descarga cuando el resultado es download_url", async () => {
    dispatchByProductKind.mockResolvedValue({
      kind: "download_url",
      signedUrl: "https://signed.test/file",
      expiresAt: "2026-02-01T00:00:00.000Z",
    });

    await fulfillOrderFromSession(ORDER, "cliente@test.dev");

    expect(dispatchByProductKind).toHaveBeenCalledWith(ORDER, PRODUCT, {
      name: "Ana Pérez",
      email: "cliente@test.dev",
    });
    expect(safeSendEmail).toHaveBeenCalledTimes(1);
    const [message, event, metadata] = safeSendEmail.mock.calls[0];
    expect(message.to).toBe("cliente@test.dev");
    expect(message.subject).toContain("Registro RGPD");
    expect(event).toBe("email.template_download_ready.failed");
    expect(metadata).toEqual({ orderId: "order-1" });
    expect(logEvent.info).toHaveBeenCalledWith(
      "dispatch.success",
      expect.objectContaining({
        orderId: "order-1",
        resultKind: "download_url",
      }),
    );
  });

  it('usa "Cliente" cuando el perfil no tiene nombre', async () => {
    dispatchByProductKind.mockResolvedValue({
      kind: "download_url",
      signedUrl: "https://signed.test/file",
      expiresAt: "2026-02-01T00:00:00.000Z",
    });

    await fulfillOrderFromSession(
      { ...ORDER, user: { full_name: null } } as Order,
      "cliente@test.dev",
    );

    expect(dispatchByProductKind.mock.calls[0][2].name).toBe("Cliente");
  });

  it("no envía email cuando el resultado no es download_url", async () => {
    dispatchByProductKind.mockResolvedValue({
      kind: "docuseal_submission",
      submissionId: "1",
    });

    await fulfillOrderFromSession(ORDER, "cliente@test.dev");

    expect(safeSendEmail).not.toHaveBeenCalled();
  });

  it("captura el fallo del dispatch y alerta a ops", async () => {
    dispatchByProductKind.mockRejectedValue(new Error("provider down"));

    await expect(
      fulfillOrderFromSession(ORDER, "cliente@test.dev"),
    ).resolves.toBeUndefined();

    expect(logEvent.error).toHaveBeenCalledWith("dispatch.failed", {
      orderId: "order-1",
      productSku: "AFD-RGPD-001",
      message: "provider down",
    });
    expect(notifyOpsError).toHaveBeenCalledWith(
      expect.objectContaining({
        event: "dispatch.failed",
        message: "provider down",
        severity: "critical",
      }),
    );
  });

  it('normaliza errores no-Error a "Unknown error"', async () => {
    dispatchByProductKind.mockRejectedValue("string failure");

    await fulfillOrderFromSession(ORDER, "cliente@test.dev");

    expect(notifyOpsError).toHaveBeenCalledWith(
      expect.objectContaining({ message: "Unknown error" }),
    );
  });
});
