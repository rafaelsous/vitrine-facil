/**
 * Parte compartilhada dos scripts administrativos do Storage
 * (backup-storage.mjs e limpar-storage.mjs): leitura das variáveis de
 * terminal, criação do client Supabase e listagem recursiva de bucket.
 *
 * A chave service_role fica só no terminal de quem roda: nunca coloque
 * no .env do app, nunca commite e nunca envie para ninguém.
 */
import { createClient } from "@supabase/supabase-js";

/**
 * Cria o client administrativo a partir de SUPABASE_URL e
 * SUPABASE_SERVICE_ROLE_KEY do terminal. Sem as variáveis, encerra com
 * código 1 e a orientação de onde defini-las.
 */
export function createStorageAdminClient() {
  const url = process.env.SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceRoleKey) {
    console.error(
      "Defina SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY no terminal antes de rodar (veja o cabeçalho do script).",
    );
    process.exit(1);
  }
  return createClient(url, serviceRoleKey, {
    auth: { persistSession: false },
  });
}

/** Lista todos os arquivos de um bucket, descendo nas pastas. */
export async function listAllFiles(supabase, bucket, prefix = "") {
  const { data, error } = await supabase.storage.from(bucket).list(prefix, { limit: 1000 });
  if (error) throw new Error(`Listar ${bucket}/${prefix}: ${error.message}`);
  const files = [];
  for (const item of data ?? []) {
    const filePath = prefix ? `${prefix}/${item.name}` : item.name;
    // Pastas vêm sem id/metadata; arquivos têm id.
    if (item.id) files.push(filePath);
    else files.push(...(await listAllFiles(supabase, bucket, filePath)));
  }
  return files;
}
