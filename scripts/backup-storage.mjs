/* global Buffer */
/**
 * Baixa todos os arquivos do Supabase Storage (buckets product-photos,
 * store-logos e catalog-photos) para uma pasta local, mantendo os
 * caminhos originais. O catalog-photos guarda as cópias públicas do
 * catálogo por link; sem a migration 0011 o bucket não existe e ele é
 * pulado com aviso.
 * O dump do banco (supabase db dump) NÃO inclui os arquivos do Storage,
 * por isso este script faz a cópia das fotos e logos no backup semanal.
 *
 * Uso (na pasta do projeto, PowerShell):
 *   $env:SUPABASE_URL = "https://SEU-PROJETO.supabase.co"
 *   $env:SUPABASE_SERVICE_ROLE_KEY = "<chave service_role do painel>"
 *   node scripts/backup-storage.mjs "C:\Backups\vitrine-facil\2026-12-17"
 *
 * Sem argumento, salva em .\backup-storage\<data de hoje>.
 * A chave service_role fica só no seu terminal: nunca coloque no .env do
 * app, nunca commite e nunca envie para ninguém. Depois de usar, feche o
 * terminal ou limpe a variável: Remove-Item Env:SUPABASE_SERVICE_ROLE_KEY
 */
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createStorageAdminClient, listAllFiles } from "./lib/storage-admin.mjs";

const destino =
  process.argv[2] ?? path.join("backup-storage", new Date().toISOString().slice(0, 10));

const supabase = createStorageAdminClient();

async function backupBucket(bucket) {
  const files = await listAllFiles(supabase, bucket);
  console.log(`\nBucket ${bucket}: ${files.length} arquivo(s)`);
  for (const file of files) {
    const { data, error } = await supabase.storage.from(bucket).download(file);
    if (error) throw new Error(`Baixar ${bucket}/${file}: ${error.message}`);
    const localPath = path.join(destino, bucket, ...file.split("/"));
    await mkdir(path.dirname(localPath), { recursive: true });
    await writeFile(localPath, Buffer.from(await data.arrayBuffer()));
    console.log(`  ${file}`);
  }
  return files.length;
}

let total = 0;
for (const bucket of ["product-photos", "store-logos", "catalog-photos"]) {
  try {
    total += await backupBucket(bucket);
  } catch (error) {
    // Bucket do catálogo só existe após a migration 0011: sem ele, o
    // backup dos demais continua em vez de falhar inteiro.
    if (bucket === "catalog-photos" && /not found/i.test(error.message)) {
      console.log("\nBucket catalog-photos não existe ainda (migration 0011 pendente); pulando.");
      continue;
    }
    throw error;
  }
}
console.log(`\nBackup do Storage concluído: ${total} arquivo(s) em ${path.resolve(destino)}`);
console.log("Lembre de limpar a variável com a chave service_role.");
