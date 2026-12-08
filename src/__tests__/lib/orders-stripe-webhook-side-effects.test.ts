import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  findFirstOrder: vi.fn(),
  findFirstProfile: vi.fn(),
  updateOrder: vi.fn(),
  safeSendEmail: vi.fn(),
  notifyOpsError: vi.fn(),
  fulfillOrderFromSession: vi.fn(),
  revalidateTag: vi.fn(),
  logEvent: { info: vi.fn(), error: vi.fn() },
  createInvoice: vi.fn(),
}));

vi.mock("@/lib/prisma/client", () => ({
  prisma: {
    orders: { findFirst: mocks.findFirstOrder, update: mocks.updateOrder },
    profiles: { findFirst: mocks.findFirstProfile },
  },
}));
vi.mock("@/lib/email/send", () => ({ safeSendEmail: mocks.safeSendEmail }));
vi.mock("@/lib/alerts/notify-ops", () => ({
  notifyOpsError: mocks.notifyOpsError,
}));
vi.mock("@/lib/orders/fulfillment", () => ({
  fulfillOrderFromSession: mocks.fulfillOrderFromSession,
}));
vi.mock("@/lib/log/structured", () => ({ logEvent: mocks.logEvent }));
vi.mock("next/cache", () => ({ revalidateTag: mocks.revalidateTag }));
vi.mock("@/lib/env", () => ({
  publicEnv: { siteUrl: "https://afiladocs.test" },
  serverEnv: {
    get easyVerifactuApiUrl() {
      return process.env.TEST_VERIFACTU_URL ?? "";
    },
    get easyVerifactuApiKey() {
      return process.env.TEST_VERIFACTU_KEY ?? "";
    },
  },
}));
vi.mock("@/lib/verifactu/easyverifactu", () => ({
  EasyVerifactuAdapter: class {
    createInvoice = mocks.createInvoice;
  },
}));
vi.mock("@/emails/PaymentConfirmation", () => ({
  PaymentConfirmation: () => null,
}));
vi.mock("@/emails/order-confirmation", () => ({
  OrderConfirmationEmail: () => null,
}));
vi.mock("@/emails/intake-required", () => ({
  IntakeRequiredEmail: () => null,
}));
vi.mock("@/emails/payment-failed", () => ({ PaymentFailedEmail: () => null }));

import {
  handleCheckoutCompleted,
  handlePaymentFailed,
} from "@/lib/orders/stripe-webhook-side-effects";

type Session = Parameters<typeof handleCheckoutCompleted>[0];
type Intent = Parameters<typeof handlePaymentFailed>[0];

const SESSION = {
  id: "cs_test_1",
  amount_total: 4900,
  currency: "eur",
  customer_details: { email: "cliente@test.dev" },
  metadata: { userId: "user-1", orderId: "order-1", productId: "prod-1" },
} as unknown as Session;

const ORDER = {
  id: "order-1",
  user_id: "user-1",
  product_id: "prod-1",
  status: "payment_completed",
  user: { full_name: "Ana" },
};

describe("stripe-webhook-side-effects", () => {
  beforeEach(() => {
    delete process.env.TEST_VERIFACTU_URL;
    delete process.env.TEST_VERIFACTU_KEY;
    mocks.findFirstOrder.mockReset().mockResolvedValue(ORDER);
    mocks.findFirstProfile.mockReset().mockResolvedValue({ nif: "12345678Z" });
    mocks.updateOrder.mockReset().mockResolvedValue({});
    mocks.safeSendEmail.mockReset().mockResolvedValue(undefined);
    mocks.notifyOpsError.mockReset();
    mocks.fulfillOrderFromSession.mockReset().mockResolvedValue(undefined);
    mocks.revalidateTag.mockReset();
    mocks.logEvent.info.mockReset();
    mocks.logEvent.error.mockReset();
    mocks.createInvoice.mockReset().mockResolvedValue({ invoiceId: "inv-1" });
  });

  describe("handleCheckoutCompleted", () => {
    it("envía confirmación de pago y despacha el pedido", async () => {
      await handleCheckoutCompleted(SESSION);

      expect(mocks.safeSendEmail).toHaveBeenCalledTimes(2);
      expect(mocks.safeSendEmail.mock.calls[0][0].subject).toContain(
        "Confirmación de pago",
      );
      expect(mocks.safeSendEmail.mock.calls[1][0].subject).toContain(
        "Comprobante de tu pedido",
      );
      expect(mocks.fulfillOrderFromSession).toHaveBeenCalledWith(
        ORDER,
        "cliente@test.dev",
      );
      expect(mocks.revalidateTag).toHaveBeenCalledWith("orders", "default");
      expect(mocks.revalidateTag).toHaveBeenCalledWith(
        "orders-user-1",
        "default",
      );
      expect(mocks.revalidateTag).toHaveBeenCalledWith(
        "order-order-1",
        "default",
      );
    });

    it("formatea el importe en euros", async () => {
      await handleCheckoutCompleted(SESSION);
      expect(mocks.safeSendEmail.mock.calls[0][0].subject).toContain(
        "Confirmación de pago",
      );
      expect(mocks.logEvent.info).toHaveBeenCalledWith("checkout.completed", {
        sessionId: "cs_test_1",
        amount: expect.stringContaining("49"),
      });
    });

    it("no envía email si la sesión no trae email del cliente", async () => {
      await handleCheckoutCompleted({
        ...SESSION,
        customer_details: {},
      } as Session);

      expect(mocks.safeSendEmail).not.toHaveBeenCalled();
      expect(mocks.fulfillOrderFromSession).not.toHaveBeenCalled();
    });

    it("solo revalida etiquetas generales si el pedido no tiene user_id", async () => {
      mocks.findFirstOrder.mockResolvedValue({ ...ORDER, user_id: null });

      await handleCheckoutCompleted(SESSION);

      expect(mocks.revalidateTag).toHaveBeenCalledTimes(2);
      expect(mocks.revalidateTag).toHaveBeenCalledWith("orders", "default");
      expect(mocks.revalidateTag).toHaveBeenCalledWith(
        "order-order-1",
        "default",
      );
    });

    it("no lanza si no existe pedido para la sesión", async () => {
      mocks.findFirstOrder.mockResolvedValue(null);

      await expect(handleCheckoutCompleted(SESSION)).resolves.toBeUndefined();
      expect(mocks.fulfillOrderFromSession).not.toHaveBeenCalled();
      expect(mocks.revalidateTag).not.toHaveBeenCalled();
    });

    it("envía email de intake cuando el estado es intake_pending", async () => {
      mocks.findFirstOrder.mockResolvedValue({
        ...ORDER,
        status: "intake_pending",
      });

      await handleCheckoutCompleted(SESSION);

      const subjects = mocks.safeSendEmail.mock.calls.map((c) => c[0].subject);
      expect(subjects.some((s: string) => s.includes("Acción requerida"))).toBe(
        true,
      );
      expect(mocks.fulfillOrderFromSession).toHaveBeenCalled();
    });

    it("omite emails y fulfillment si el pedido ya está entregado (idempotencia)", async () => {
      mocks.findFirstOrder.mockResolvedValue({ ...ORDER, status: "delivered" });

      await handleCheckoutCompleted(SESSION);

      expect(mocks.fulfillOrderFromSession).not.toHaveBeenCalled();
      expect(mocks.logEvent.info).toHaveBeenCalledWith(
        "dispatch.skipped_idempotent",
        {
          orderId: "order-1",
          status: "delivered",
        },
      );
      // Solo el email de confirmación de pago
      expect(mocks.safeSendEmail).toHaveBeenCalledTimes(1);
    });

    it("no genera factura Verifactu si falta configuración", async () => {
      await handleCheckoutCompleted(SESSION);
      expect(mocks.createInvoice).not.toHaveBeenCalled();
    });

    it("no genera factura Verifactu si falta metadata.userId", async () => {
      process.env.TEST_VERIFACTU_URL = "https://verifactu.test";
      process.env.TEST_VERIFACTU_KEY = "key";

      await handleCheckoutCompleted({
        ...SESSION,
        metadata: { orderId: "order-1" },
      } as Session);

      expect(mocks.createInvoice).not.toHaveBeenCalled();
    });

    it("genera factura Verifactu y persiste invoice_id", async () => {
      process.env.TEST_VERIFACTU_URL = "https://verifactu.test";
      process.env.TEST_VERIFACTU_KEY = "key";

      await handleCheckoutCompleted(SESSION);

      expect(mocks.findFirstProfile).toHaveBeenCalledWith({
        where: { id: "user-1" },
        select: { nif: true },
      });
      expect(mocks.createInvoice).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: "order-1",
          userId: "user-1",
          productId: "prod-1",
          amountCents: 4900,
          currency: "eur",
          customerNif: "12345678Z",
        }),
      );
      expect(mocks.updateOrder).toHaveBeenCalledWith({
        where: { stripe_session_id: "cs_test_1" },
        data: { invoice_id: "inv-1", invoiced_at: expect.any(Date) },
      });
      expect(mocks.logEvent.info).toHaveBeenCalledWith(
        "verifactu.invoice.created",
        expect.objectContaining({ invoiceId: "inv-1" }),
      );
    });

    it("usa el id de sesión como orderId y NIF vacío si faltan datos", async () => {
      process.env.TEST_VERIFACTU_URL = "https://verifactu.test";
      process.env.TEST_VERIFACTU_KEY = "key";
      mocks.findFirstProfile.mockResolvedValue(null);

      await handleCheckoutCompleted({
        ...SESSION,
        metadata: { userId: "user-1" },
      } as Session);

      expect(mocks.createInvoice).toHaveBeenCalledWith(
        expect.objectContaining({
          orderId: "cs_test_1",
          customerNif: "",
        }),
      );
      expect(mocks.updateOrder).not.toHaveBeenCalled();
    });

    it("captura el fallo de Verifactu sin romper el webhook", async () => {
      process.env.TEST_VERIFACTU_URL = "https://verifactu.test";
      process.env.TEST_VERIFACTU_KEY = "key";
      mocks.createInvoice.mockRejectedValue(new Error("api caída"));

      await expect(handleCheckoutCompleted(SESSION)).resolves.toBeUndefined();

      expect(mocks.logEvent.error).toHaveBeenCalledWith(
        "verifactu.invoice.failed",
        {
          message: "api caída",
          sessionId: "cs_test_1",
        },
      );
    });
  });

  describe("handlePaymentFailed", () => {
    it("usa receipt_email y envía el aviso de pago fallido", async () => {
      await handlePaymentFailed({
        id: "pi_1",
        receipt_email: "recibo@test.dev",
        last_payment_error: { message: "tarjeta rechazada" },
      } as unknown as Intent);

      expect(mocks.logEvent.error).toHaveBeenCalledWith("payment.failed", {
        intentId: "pi_1",
        lastError: "tarjeta rechazada",
      });
      expect(mocks.safeSendEmail).toHaveBeenCalledTimes(1);
      expect(mocks.safeSendEmail.mock.calls[0][0].to).toBe("recibo@test.dev");
      expect(mocks.safeSendEmail.mock.calls[0][1]).toBe(
        "email.payment_failed.failed",
      );
    });

    it("cae al email de billing_details si no hay receipt_email", async () => {
      await handlePaymentFailed({
        id: "pi_2",
        receipt_email: null,
        last_payment_error: {
          payment_method: { billing_details: { email: "billing@test.dev" } },
        },
      } as unknown as Intent);

      expect(mocks.safeSendEmail.mock.calls[0][0].to).toBe("billing@test.dev");
    });

    it("no envía email si no hay ninguna dirección", async () => {
      await handlePaymentFailed({ id: "pi_3" } as unknown as Intent);

      expect(mocks.safeSendEmail).not.toHaveBeenCalled();
      expect(mocks.logEvent.error).toHaveBeenCalledWith("payment.failed", {
        intentId: "pi_3",
        lastError: undefined,
      });
    });
  });
});
