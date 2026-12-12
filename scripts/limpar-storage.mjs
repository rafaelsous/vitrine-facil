/**
 * Limpa os arquivos de teste do Supabase Storage: fotos de produto
 * (bucket product-photos) e logos das lojas (bucket store-logos).
 * Apaga os ARQUIVOS; os buckets em si permanecem, para a cliente poder
 * subir fotos e logo novas no uso real.
 *
 * Uso (na pasta do projeto, PowerShell):
 *   $env:SUPABASE_URL = "https://SEU-PROJETO.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<chave service_role do painel>"
 *   node scripts/limpar-storage.mjs              -> só lista (não apaga)
 *   node scripts/limpar-storage.mjs --confirmar  -> apaga de verdade
 *   node scripts/limpar-storage.mjs --confirmar --manter-logos
 *       -> apaga só as fotos de produto, preservando as logos
 *   node scripts/limpar-storage.mjs --confirmar --remover-bucket-logos
 *       -> apaga as logos E o bucket store-logos em si. ATENÇÃO: sem o
 *          bucket, o app não consegue enviar logo de loja (cadastro e
 *          aba Conta) até recriá-lo rodando de novo a migration
 *          0003_store_logos.sql. Use só se for isso mesmo que você quer;
 *          para o uso real da cliente, o padrão (esvaziar e manter o
 *          bucket) é o recomendado.
 *
 * A chave service_role fica só no seu terminal: nunca coloque no .env do
 * app, nunca commite e nunca envie para ninguém. Depois de usar, feche o
 * terminal ou limpe a variável: Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const confirmar = process.argv.includes("--confirmar");
const manterLogos = process.argv.includes("--manter-logos");
const removerBucketLogos = process.argv.includes("--remover-bucket-logos");

if (manterLogos && removerBucketLogos) {
  console.error("Use --manter-logos OU --remover-bucket-logos, não os dois.");
  process.exit(1);
}

if (!url || !serviceRoleKey) {
  console.error(
    "Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no terminal antes de rodar (veja o cabeçalho do script).",
  );
  process.exit(1);
}

const supabase = createClient(url, serviceRoleKey, {
  auth: { persistSession: false },
});

/** Lista todos os arquivos de um bucket, descendo nas pastas. */
async function listAllFiles(bucket, prefix = "") {
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw new Error(`Listar ${bucket}/${prefix}: ${error.message}`);
  const files = [];
  for (const item of data ?? []) {
    const path = prefix ? `${prefix}/${item.name}` : item.name;
    // Pastas vêm sem id/metadata; arquivos têm id.
    if (item.id) files.push(path);
    else files.push(...(await listAllFiles(bucket, path)));
  }
  return files;
}

async function cleanBucket(bucket) {
  const files = await listAllFiles(bucket);
  console.log(`\nBucket ${bucket}: ${files.length} arquivo(s)`);
  files.forEach((file) => console.log(`  ${file}`));
  if (files.length === 0) return;
  if (!confirmar) {
    console.log("  (pré-visualização: nada foi apagado; use --confirmar)");
    return;
  }
  // Remove em lotes de 100 (limite confortável da API).
  for (let i = 0; i < files.length; i += 100) {
    const batch = files.slice(i, i + 100);
    const { error } = await supabase.storage.from(bucket).remove(batch);
    if (error) throw new Error(`Apagar em ${bucket}: ${error.message}`);
  }
  console.log(`  ${files.length} arquivo(s) apagados de ${bucket}.`);
}

const buckets = manterLogos ? ["product-photos"] : ["product-photos", "store-logos"];
for (const bucket of buckets) {
  await cleanBucket(bucket);
}
if (removerBucketLogos) {
  if (!confirmar) {
    console.log("\nBucket store-logos seria REMOVIDO (pré-visualização: nada foi apagado).");
  } else {
    const { error } = await supabase.storage.deleteBucket("store-logos");
    if (error) throw new Error(`Remover bucket store-logos: ${error.message}`);
    console.log(
      "\nBucket store-logos removido. Para voltar a enviar logos, rode de novo a migration 0003_store_logos.sql.",
    );
  }
}
console.log(
  confirmar
    ? "\nStorage limpo. Lembre de limpar a variável com a chave service_role."
    : "\nNada foi apagado. Rode com --confirmar para limpar de verdade.",
);
