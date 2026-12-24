import { useEffect, useState } from "react";
import { Image, View, type ImageStyle, type StyleProp } from "react-native";
import { ImageOff } from "lucide-react-native";

import { cachedImageUri, ensureCachedImage } from "../lib/imageCache";

type Props = {
  /** Bucket do Storage (ex.: "product-photos", "store-logos"). */
  bucket: string;
  /** Caminho imutável no Storage; é a chave do cache local. */
  path: string;
  /** URL assinada atual, quando há rede/refresh recente. */
  remoteUrl?: string;
  style?: StyleProp<ImageStyle>;
  resizeMode?: "cover" | "contain" | "stretch" | "center";
  accessibilityLabel?: string;
  /** Chamado quando nem arquivo local nem URL remota exibem. */
  onError?: () => void;
};

type Resolved = { key: string; localUri?: string; remoteFailed?: boolean };

/**
 * Imagem da loja com cache no aparelho: se o arquivo local existe,
 * exibe dele (offline e com URL assinada expirada inclusive); senão
 * exibe da URL assinada enquanto baixa para o cache em segundo plano
 * e troca para o arquivo local quando ele chega. Sem arquivo e sem
 * URL (offline antes da primeira exibição), mostra o espaço vazio no
 * mesmo tamanho — nunca imagem quebrada.
 */
export function CachedImage({
  bucket,
  path,
  remoteUrl,
  style,
  resizeMode = "cover",
  accessibilityLabel,
  onError,
}: Readonly<Props>) {
  const key = `${bucket}:${path}`;
  // Estado carrega a chave a que pertence: trocar de foto não mostra
  // a anterior nem exige reset síncrono dentro do efeito.
  const [resolved, setResolved] = useState<Resolved>({ key });
  const current = resolved.key === key ? resolved : { key };
  const localUri = current.localUri;

  useEffect(() => {
    let active = true;
    void cachedImageUri(bucket, path).then((uri) => {
      if (!active) return;
      if (uri) {
        setResolved({ key, localUri: uri });
      } else if (remoteUrl) {
        void ensureCachedImage(bucket, path, remoteUrl).then((downloaded) => {
          if (active && downloaded) setResolved({ key, localUri: downloaded });
        });
      }
    });
    return () => {
      active = false;
    };
  }, [bucket, path, remoteUrl, key]);

  const uri = localUri ?? (current.remoteFailed ? undefined : remoteUrl);
  if (!uri) {
    // Placeholder visível (fundo + ícone), nunca transparente/preto:
    // offline antes do download, a pessoa vê que a foto existe mas
    // ainda não está no aparelho.
    return (
      <View
        style={[
          style,
          {
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: "#E2E8F0",
            overflow: "hidden",
          },
        ]}
        accessibilityLabel={accessibilityLabel}
      >
        <ImageOff color="#64748B" size={32} />
      </View>
    );
  }
  return (
    <Image
      source={{ uri }}
      style={style}
      resizeMode={resizeMode}
      accessibilityLabel={accessibilityLabel}
      onError={() => {
        if (localUri) {
          // Arquivo local ilegível: volta para a URL remota se houver.
          setResolved({ key });
          if (!remoteUrl) onError?.();
        } else {
          setResolved({ key, remoteFailed: true });
          onError?.();
        }
      }}
    />
  );
}
