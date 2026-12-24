import {
  customerBalance,
  isFiado,
  isOverdue,
  paymentMethodLabel,
  receivableStatus,
  saleBalance,
  saleEditBlockedReason,
  saleHasPendingSync,
  summarizeReceivables,
} from "../lib/receivables";
import { customerStats, formatPhoneInput } from "../lib/customers";

const today = new Date(2026, 11, 12);
const fiado = (over: Partial<Parameters<typeof saleBalance>[0]> = {}) => ({
  payment: "Fiado",
  total: 100,
  amountPaid: 0,
  dueDate: "2026-12-20",
  customerId: "c1",
  ...over,
});

describe("venda a prazo: saldo e status", () => {
  it("rótulo visível é A prazo; valor gravado continua Fiado", () => {
    expect(paymentMethodLabel("Fiado")).toBe("A prazo");
    expect(paymentMethodLabel(" fiado ")).toBe("A prazo");
    expect(paymentMethodLabel("Pix")).toBe("Pix");
  });

  it("identifica venda a prazo sem diferenciar caixa/espaços", () => {
    expect(isFiado({ payment: " fiado " })).toBe(true);
    expect(isFiado({ payment: "Pix" })).toBe(false);
  });

  it("saldo é total menos pago; venda à vista não tem saldo", () => {
    expect(saleBalance(fiado())).toBe(100);
    expect(saleBalance(fiado({ amountPaid: 40 }))).toBe(60);
    expect(saleBalance(fiado({ amountPaid: 100 }))).toBe(0);
    expect(saleBalance({ payment: "Pix", total: 100, amountPaid: 100 })).toBe(0);
  });

  it("status: a receber, parcial, vencido e pago", () => {
    expect(receivableStatus(fiado(), today)).toBe("a-receber");
    expect(receivableStatus(fiado({ amountPaid: 40 }), today)).toBe("parcial");
    expect(receivableStatus(fiado({ dueDate: "2026-12-10" }), today)).toBe("vencido");
    expect(receivableStatus(fiado({ amountPaid: 100, dueDate: "2026-12-10" }), today)).toBe("pago");
    expect(receivableStatus({ payment: "Pix", total: 50, amountPaid: 50 }, today)).toBe("pago");
  });

  it("vence hoje ainda não está vencido", () => {
    expect(isOverdue(fiado({ dueDate: "2026-12-12" }), today)).toBe(false);
    expect(isOverdue(fiado({ dueDate: "2026-12-11" }), today)).toBe(true);
    expect(isOverdue(fiado({ dueDate: null }), today)).toBe(false);
  });
});

describe("resumo de contas a receber", () => {
  const sales = [
    fiado(),
    fiado({ total: 50, amountPaid: 20, dueDate: "2026-12-01" }),
    fiado({ total: 80, amountPaid: 80 }),
    { payment: "Pix", total: 200, amountPaid: 200, customerId: "c2" },
    fiado({ total: 30, customerId: "c2" }),
  ];

  it("soma abertos e vencidos", () => {
    expect(summarizeReceivables(sales, today)).toEqual({
      total: 160,
      openCount: 3,
      overdueTotal: 30,
      overdueCount: 1,
    });
  });

  it("saldo por cliente", () => {
    expect(customerBalance(sales, "c1")).toBe(130);
    expect(customerBalance(sales, "c2")).toBe(30);
    expect(customerBalance(sales, "ninguem")).toBe(0);
  });
});

describe("clientes: telefone e histórico", () => {
  it("máscara de celular e fixo", () => {
    expect(formatPhoneInput("11987654321")).toBe("(11) 98765-4321");
    expect(formatPhoneInput("1134567890")).toBe("(11) 3456-7890");
    expect(formatPhoneInput("(11) 98765-4321")).toBe("(11) 98765-4321");
    expect(formatPhoneInput("")).toBe("");
  });

  it("resumo de compras e categoria mais comprada", () => {
    const products = [
      { id: "p1", category: "Roupas" },
      { id: "p2", category: "Calçados" },
    ];
    const sales = [
      { customerId: "c1", productId: "p1", quantity: 2, total: 100 },
      { customerId: "c1", productId: "p2", quantity: 1, total: 80 },
      { customerId: "c1", productId: "p1", quantity: 1, total: 50 },
      { customerId: "c2", productId: "p2", quantity: 5, total: 400 },
    ];
    expect(customerStats(sales, products, "c1")).toEqual({
      purchaseCount: 3,
      totalPurchased: 230,
      topCategory: "Roupas",
    });
    // Venda com vários produtos: categoria soma item a item.
    const multiItemSales = [
      {
        customerId: "c1",
        productId: "p1",
        quantity: 5,
        total: 300,
        items: [
          { productId: "p1", quantity: 1 },
          { productId: "p2", quantity: 4 },
        ],
      },
    ];
    expect(customerStats(multiItemSales, products, "c1").topCategory).toBe("Calçados");
    expect(customerStats(sales, products, "ninguem")).toEqual({
      purchaseCount: 0,
      totalPurchased: 0,
      topCategory: undefined,
    });
  });
});

describe("edição de venda com pagamentos", () => {
  it("sem pagamentos, edição liberada", () => {
    expect(saleEditBlockedReason({ payments: [] })).toBeNull();
  });

  it("com pagamento registrado, bloqueia com explicação em português", () => {
    const reason = saleEditBlockedReason({ payments: [{ id: "p1" }] });
    expect(reason).toContain("pagamentos registrados");
    expect(reason).toContain("exclua a venda e registre novamente");
  });
});

describe("selo de pendência na lista de vendas", () => {
  it("venda registrada offline tem pendência", () => {
    expect(saleHasPendingSync({ pending: true, payments: [] })).toBe(true);
  });

  it("pagamento a prazo pendente em venda online tem pendência", () => {
    expect(saleHasPendingSync({ payments: [{ pending: true }] })).toBe(true);
  });

  it("venda e pagamentos sincronizados não têm pendência", () => {
    expect(saleHasPendingSync({ payments: [{}, { pending: false }] })).toBe(false);
    expect(saleHasPendingSync({ payments: [] })).toBe(false);
  });
});
