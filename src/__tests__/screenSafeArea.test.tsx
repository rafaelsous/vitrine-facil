import { render } from "@testing-library/react-native";
import { Text } from "react-native";

import { Screen, TopSafeAreaConsumedProvider } from "../components/Screen";

/**
 * A safe area superior tem um dono só: a Screen, ou a faixa global
 * de sincronização quando visível. Sem isso a faixa ficava por trás
 * da barra de status e a Screen somava o inset de novo abaixo dela.
 */
type JsonNode = {
  props?: Record<string, unknown>;
  children?: (JsonNode | string)[] | null;
};

function findEdges(node: JsonNode | string | null, found: string[][] = []): string[][] {
  if (!node || typeof node === "string") return found;
  if (Array.isArray(node.props?.edges)) found.push(node.props.edges as string[]);
  for (const child of node.children ?? []) findEdges(child, found);
  return found;
}

function safeAreaEdges(view: Awaited<ReturnType<typeof render>>) {
  const found = findEdges(view.toJSON() as JsonNode);
  expect(found).toHaveLength(1);
  return found[0];
}

describe("safe area superior da Screen", () => {
  it("sem faixa global, a Screen aplica a edge top", async () => {
    const view = await render(
      <Screen>
        <Text>Conteúdo</Text>
      </Screen>,
    );
    expect(safeAreaEdges(view)).toEqual(["top"]);
  });

  it("com a faixa consumindo o inset, a Screen não duplica", async () => {
    const view = await render(
      <TopSafeAreaConsumedProvider consumed>
        <Screen>
          <Text>Conteúdo</Text>
        </Screen>
      </TopSafeAreaConsumedProvider>,
    );
    expect(safeAreaEdges(view)).toEqual([]);
  });
});
