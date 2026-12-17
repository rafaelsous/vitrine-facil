/* global Buffer */
/**
 * Baixa todos os arquivos do Supabase Storage (buckets product-photos e
 * store-logos) para uma pasta local, mantendo os caminhos originais.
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
import { createClient } from "@supabase/supabase-js";

const url = process.env.SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const destino =
  process.argv[2] ?? path.join("backup-storage", new Date().toISOString().slice(0, 10));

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
    const filePath = prefix ? `${prefix}/${item.name}` : item.name;
    // Pastas vêm sem id/metadata; arquivos têm id.
    if (item.id) files.push(filePath);
    else files.push(...(await listAllFiles(bucket, filePath)));
  }
  return files;
}

async function backupBucket(bucket) {
  const files = await listAllFiles(bucket);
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
for (const bucket of ["product-photos", "store-logos"]) {
  total += await backupBucket(bucket);
}
console.log(`\nBackup do Storage concluído: ${total} arquivo(s) em ${path.resolve(destino)}`);
console.log("Lembre de limpar a variável com a chave service_role.");
