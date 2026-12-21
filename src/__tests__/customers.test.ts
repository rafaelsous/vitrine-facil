import { filterCustomersByQuery } from "../lib/customers";

const customers = [
  { name: "Maria José", phone: "(11) 98765-4321" },
  { name: "João Pedro", phone: null },
  { name: "Ana Clara", phone: "21 3456-7890" },
];

describe("filterCustomersByQuery", () => {
  it("busca vazia retorna todos os clientes", () => {
    expect(filterCustomersByQuery(customers, "")).toHaveLength(3);
    expect(filterCustomersByQuery(customers, "   ")).toHaveLength(3);
  });

  it("busca por nome sem acento nem caixa", () => {
    expect(filterCustomersByQuery(customers, "jose").map((c) => c.name)).toEqual(["Maria José"]);
    expect(filterCustomersByQuery(customers, "JOÃO").map((c) => c.name)).toEqual(["João Pedro"]);
  });

  it("busca pelos dígitos do telefone, ignorando a formatação", () => {
    expect(filterCustomersByQuery(customers, "98765").map((c) => c.name)).toEqual(["Maria José"]);
    expect(filterCustomersByQuery(customers, "3456-7890").map((c) => c.name)).toEqual([
      "Ana Clara",
    ]);
  });

  it("sem correspondência retorna lista vazia, inclusive cliente sem telefone", () => {
    expect(filterCustomersByQuery(customers, "99999")).toEqual([]);
    expect(filterCustomersByQuery(customers, "xyz")).toEqual([]);
  });
});
