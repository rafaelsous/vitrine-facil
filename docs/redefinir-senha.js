// Página de redefinição de senha do Vitrine Fácil.
//
// O link do e-mail chega com o token de recuperação no fragmento da URL
// (#access_token=...&type=recovery). O token fica só em memória: o
// fragmento é apagado da barra de endereços logo na leitura, nada é
// gravado em armazenamento nem enviado para outro lugar além da API de
// autenticação do próprio projeto.
(function () {
  "use strict";

  let formulario = document.getElementById("formulario");
  let instrucao = document.getElementById("instrucao");
  let mensagem = document.getElementById("mensagem");
  let botao = document.getElementById("salvar");
  let campoSenha = document.getElementById("nova-senha");
  let campoConfirmacao = document.getElementById("confirmacao");

  function mostrar(texto, classe) {
    mensagem.textContent = texto;
    mensagem.className = "mensagem" + (classe ? " " + classe : "");
  }

  let fragmento = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  let token = fragmento.get("access_token");
  let tipo = fragmento.get("type");
  let erroLink = fragmento.get("error_description") || fragmento.get("error");
  // Apaga o token da URL (histórico, compartilhamento, captura de tela).
  window.history.replaceState(null, "", window.location.pathname);

  if (erroLink || !token || tipo !== "recovery") {
    instrucao.textContent =
      "Este link de redefinição não é válido ou já expirou. Volte ao aplicativo Vitrine Fácil, toque em “Esqueci minha senha” e peça um novo link.";
    return;
  }

  formulario.hidden = false;

  formulario.addEventListener("submit", function (evento) {
    evento.preventDefault();
    let senha = campoSenha.value;
    if (senha.length < 6) {
      mostrar("A senha precisa ter pelo menos 6 caracteres.", "erro");
      return;
    }
    if (senha !== campoConfirmacao.value) {
      mostrar("As senhas não conferem. Confira e tente de novo.", "erro");
      return;
    }

    let config = window.CATALOGO_CONFIG || {};
    let base = String(config.SUPABASE_URL || "").replace(/\/+$/, "");
    let chave = String(config.SUPABASE_ANON_KEY || "");
    if (!base || !chave || base.indexOf("SEU-PROJETO") !== -1) {
      mostrar("Não foi possível concluir agora. Tente de novo em alguns minutos.", "erro");
      return;
    }

    botao.disabled = true;
    mostrar("Salvando a nova senha…");

    fetch(base + "/auth/v1/user", {
      method: "PUT",
      headers: {
        apikey: chave,
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ password: senha }),
    })
      .then(function (resposta) {
        if (resposta.ok) {
          formulario.hidden = true;
          instrucao.textContent = "Senha alterada com sucesso.";
          mostrar("Volte ao aplicativo Vitrine Fácil e entre com a nova senha.", "sucesso");
          token = null;
          return;
        }
        botao.disabled = false;
        if (resposta.status === 401 || resposta.status === 403) {
          mostrar(
            "Este link expirou. Volte ao aplicativo e peça um novo link em “Esqueci minha senha”.",
            "erro",
          );
        } else if (resposta.status === 422) {
          mostrar("Essa senha não foi aceita. Use pelo menos 6 caracteres.", "erro");
        } else {
          mostrar("Não foi possível salvar a senha. Tente de novo em alguns minutos.", "erro");
        }
      })
      .catch(function () {
        botao.disabled = false;
        mostrar("Sem conexão no momento. Confira a internet e tente de novo.", "erro");
      });
  });
})();
