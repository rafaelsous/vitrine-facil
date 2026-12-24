import { buildReceiptHtml, escapeHtml, receiptFileName } from "../lib/receipt";

describe("escapeHtml", () => {
  it("escapa os caracteres que quebrariam o HTML", () => {
    expect(escapeHtml(`<b>"Ana" & 'Modas'</b>`)).toBe(
      "&lt;b&gt;&quot;Ana&quot; &amp; &#39;Modas&#39;&lt;/b&gt;",
    );
  });
});

describe("buildReceiptHtml", () => {
  it("recibo de venda a prazo parcial: itens, vencimento, pago e saldo", () => {
    const html = buildReceiptHtml({
      storeName: "Ana <Modas>",
      customerName: "Juliana Almeida",
      customerPhone: "(11) 90000-0002",
      sale: {
        total: 189.9,
        payment: "Fiado",
        date: "2026-12-22T12:00:00",
        dueDate: "2027-01-29",
        amountPaid: 80,
      },
      items: [
        { name: "Tênis Casual", variantLabel: "38", quantity: 1, unitPrice: 189.9, total: 189.9 },
      ],
      today: new Date(2026, 11, 23),
    });
    expect(html).toContain("Ana &lt;Modas&gt;");
    expect(html).not.toContain("Ana <Modas>");
    expect(html).toContain("Recibo de venda · 22/12/2026");
    expect(html).toContain("Juliana Almeida");
    expect(html).toContain("Tênis Casual · Tam. 38");
    expect(html).toContain("A prazo");
    expect(html).not.toContain("Fiado");
    expect(html).toContain("Parcial");
    expect(html).toContain("29/01/2027");
    expect(html).toContain("Saldo a receber");
    // money() usa espaço não separável entre R$ e o valor.
    expect(html.replace(/\u00a0/g, " ")).toContain("R$ 109,90");
    expect(html).not.toMatch(/https?:\/\//);
  });

  it("recibo pago à vista não mostra vencimento nem saldo", () => {
    const html = buildReceiptHtml({
      storeName: "Ana Modas",
      customerName: null,
      sale: { total: 149.9, payment: "Pix", date: "2026-12-22T12:00:00", amountPaid: 149.9 },
      items: [{ name: "Vestido", quantity: 1, unitPrice: 149.9, total: 149.9 }],
    });
    expect(html).toContain("Sem cliente");
    expect(html).toContain("Pix");
    expect(html).toContain("Pago");
    expect(html).not.toContain("Vencimento");
    expect(html).not.toContain("Saldo a receber");
  });

  it("nome do arquivo do recibo", () => {
    expect(receiptFileName("Ana Modas", "2026-12-22T12:00:00")).toBe(
      "recibo-ana-modas-2026-12-22.pdf",
    );
  });
});
