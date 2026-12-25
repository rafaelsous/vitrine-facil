import { Text } from "react-native";
import { Card } from "./Card";
import { getThemeColors } from "../theme";
import { useApp } from "../store/AppStore";
import { PRO_MESSAGE } from "../lib/plan";
export function ProNotice({ title = "Recurso do plano Pro" }: Readonly<{ title?: string }>) {
  const { isDark } = useApp();
  const colors = getThemeColors(isDark);
  return (
    <Card>
      <Text style={{ color: colors.text, fontWeight: "700", fontSize: 16 }}>{title}</Text>
      <Text style={{ color: colors.muted, marginTop: 6 }}>{PRO_MESSAGE}</Text>
    </Card>
  );
}
