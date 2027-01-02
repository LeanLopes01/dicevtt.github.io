/* ASSINATURA DAS GUILDAS — planos, situação, uso, faturas e cancelamento.
   Só mostra o que a API devolve: nenhum preço, limite ou situação mora aqui. */
(function () {
  "use strict";
  var E = window.dvEsc;
  var LIMITES = [
    ["active_guilds_per_owner", "Guildas próprias"], ["active_members_per_guild", "Membros por guilda"],
    ["active_campaigns_per_guild", "Campanhas por guilda"], ["maps_per_guild", "Mapas do mundo por guilda"],
    ["pois_per_map", "Locais por mapa"], ["storage_bytes_per_owner", "Armazenamento"]
  ];
  var RECURSOS = [["world_map", "Mapa do mundo (Atlas)"], ["basic_pois", "Cidades, masmorras e locais"], ["custom_map_layers", "Camadas próprias no mapa"]];
  var SITUACAO = {
    awaiting_payment: ["AGUARDANDO PAGAMENTO", "selo-alerta"], processing: ["EM PROCESSAMENTO", "selo-alerta"], active: ["ATIVA", "selo-ok"],
    overdue: ["EM ATRASO", "selo-erro"], cancel_scheduled: ["CANCELAMENTO AGENDADO", "selo-alerta"], cancelled: ["CANCELADA", "selo-mudo"],
    expired: ["EXPIRADA", "selo-mudo"], refunded: ["REEMBOLSADA", "selo-mudo"], chargeback: ["CONTESTADA NO CARTÃO", "selo-erro"]
  };
  var PAGAMENTO = { pending: "A vencer", processing: "Em análise", paid: "Paga", overdue: "Em atraso", refused: "Recusada", refunded: "Reembolsada", chargeback: "Contestada", deleted: "Removida" };

  function tamanho(b) {
    b = Number(b) || 0;
    var gb = b / 1073741824, mb = b / 1048576;
    return (gb >= 1 ? gb : mb).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + (gb >= 1 ? " GB" : " MB");
  }
  // O servidor usa 1.000.000 como "sem limite" (planos.sql)
  function ilimitado(chave, v) { return chave !== "storage_bytes_per_owner" && Number(v) >= 1000000; }
  function valor(chave, v) { return v == null ? "—" : ilimitado(chave, v) ? "Ilimitado" : chave === "storage_bytes_per_owner" ? tamanho(v) : Number(v).toLocaleString("pt-BR"); }
  // Datas sem hora ("2027-01-10") não podem voltar um dia por causa do fuso
  function dia(iso) { return dvData(/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? iso + "T12:00:00" : iso); }
  function periodo(n) { return n === 1 ? "/mês" : n === 12 ? "/ano" : "/" + n + " meses"; }

  function situacao(b) {
    var s = b.subscription, a = b.access;
    if (!s) return '<span class="selo selo-mudo">PLANO GRATUITO</span><p>Você usa as Guildas com os limites do plano gratuito.</p>';
    var t = SITUACAO[s.status] || [String(s.status).toUpperCase(), "selo-mudo"];
    var p = '<strong>' + E(s.plan.name) + '</strong> · ' + E(dvPreco(s.amountCents, s.currency)) + periodo(s.frequencyMonths);
    var avisos = [];
    if (s.status === "active") avisos.push("Próxima cobrança em " + dia(s.nextDueDate || s.currentPeriodEnd) + ".");
    if (s.status === "awaiting_payment") avisos.push("O pagamento ainda não foi concluído. Nada é liberado antes da confirmação.");
    if (s.status === "processing") avisos.push("A operadora está analisando o pagamento. O acesso libera sozinho quando confirmar.");
    if (s.status === "overdue") avisos.push("A última cobrança não foi paga. Regularize para não perder os limites do plano.");
    if (s.status === "chargeback") avisos.push("A cobrança foi contestada no cartão. Fale com o suporte para regularizar.");
    if (a.state === "grace") avisos.push("Você está no prazo de tolerância, até " + dia(a.graceUntil) + ".");
    else if (a.state === "active" && s.status === "cancel_scheduled") avisos.push("Não haverá novas cobranças. Você usa o plano até " + dia(a.validUntil) + ".");
    else if (a.state !== "active" && s.status !== "awaiting_payment" && s.status !== "processing")
      avisos.push("Agora valem os limites do plano gratuito. Nada foi apagado: o que passa do limite fica só para leitura.");
    return '<span class="selo ' + t[1] + '">' + t[0] + '</span><p>' + p + '</p>' +
      avisos.map(function (x) { return '<p class="guilda-aviso">' + E(x) + '</p>'; }).join("");
  }

  function uso(b) {
    var l = b.limits || {}, u = b.usage || {};
    return '<p class="subtitulo-form">SEU USO</p><div class="uso-lista">' + LIMITES.filter(function (x) { return u[x[0]] != null && l[x[0]] && !ilimitado(x[0], l[x[0]]); }).map(function (x) {
      var usado = Number(u[x[0]]), max = Number(l[x[0]]), pct = Math.min(100, Math.round(usado / max * 100));
      return '<div class="uso"><div><span>' + x[1] + '</span><span>' + valor(x[0], usado) + ' de ' + valor(x[0], max) + '</span></div>' +
        '<div class="uso-barra' + (pct >= 90 ? ' is-cheia' : '') + '" role="progressbar" aria-label="' + x[1] + '" aria-valuemin="0" aria-valuemax="100" aria-valuenow="' + pct + '"><i style="width:' + pct + '%"></i></div></div>';
    }).join("") + '</div>';
  }

  function faturas(b) {
    if (!b.payments || !b.payments.length) return "";
    return '<p class="subtitulo-form">COBRANÇAS</p><div class="tabela-rolagem"><table class="tabela-planos"><thead><tr><th>Vencimento</th><th>Valor</th><th>Situação</th><th>Fatura</th></tr></thead><tbody>' +
      b.payments.map(function (p) {
        var url = dvUrlSegura(p.invoiceUrl);
        return '<tr><td>' + dia(p.dueDate) + '</td><td>' + E(dvPreco(p.amountCents, p.currency)) + '</td><td>' + E(PAGAMENTO[p.status] || p.status) +
          (p.refundedCents && p.status !== "refunded" ? " · " + E(dvPreco(p.refundedCents, p.currency)) + " devolvidos" : "") + '</td><td>' +
          (url ? '<a href="' + E(url) + '" target="_blank" rel="noopener noreferrer">Abrir</a>' : "—") + '</td></tr>';
      }).join("") + '</tbody></table></div>';
  }

  // Enquanto as assinaturas não abrem: avisa, explica e não oferece nenhum botão de compra
  function emConstrucao(cat) {
    var gratis = cat.gratis && cat.gratis.limits || {};
    return '<div class="guilda-obra" role="note"><span class="selo selo-alerta">EM CONSTRUÇÃO</span>' +
      '<p><strong>As assinaturas das Guildas ainda estão em testes.</strong> Abaixo estão os planos que estamos preparando. Ainda não é possível assinar, nada é cobrado, e preços e limites podem mudar até a abertura.</p></div>' +
      '<p class="subtitulo-form">COMO VAI FUNCIONAR</p><ul class="guilda-explica">' +
      '<li><strong>Só o dono da guilda assina.</strong> Quem participa não paga nada.</li>' +
      '<li><strong>O plano aumenta os limites da guilda:</strong> membros, campanhas, locais no Atlas e espaço para mapas e arquivos.</li>' +
      '<li><strong>O plano gratuito continua.</strong> ' + (gratis.active_members_per_guild ? 'Hoje ele permite ' + valor("active_guilds_per_owner", gratis.active_guilds_per_owner) + ' guilda própria com até ' + valor("active_members_per_guild", gratis.active_members_per_guild) + ' membros.' : '') + '</li>' +
      '<li><strong>Jogar continua sem assinatura.</strong> Salas e campanhas salvas no seu computador não dependem dela.</li>' +
      '<li><strong>Nada será apagado se você cancelar.</strong> O que passar do limite gratuito ficará só para leitura.</li></ul>';
  }

  function planos(cat, b, meses) {
    var todos = cat.planos || [], s = b.subscription;
    if (!todos.length) return '<p class="status-msg" style="padding:8px 0">Os planos pagos ainda não estão à venda.</p>';
    var opcoes = todos.map(function (p) { return p.frequency_months; }).filter(function (v, i, l) { return l.indexOf(v) === i; }).sort(function (x, y) { return x - y; });
    if (opcoes.indexOf(meses) < 0) meses = opcoes[0];
    var lista = todos.filter(function (p) { return p.frequency_months === meses; });
    // Com uma assinatura cobrando, trocar de plano passa por cancelar: nunca duas cobranças ao mesmo tempo
    var cobrando = s && ["processing", "active", "overdue", "chargeback"].indexOf(s.status) >= 0;
    var colunas = [{ nome: cat.gratis ? cat.gratis.name : "Gratuito", limits: cat.gratis ? cat.gratis.limits : {}, recursos: cat.gratis ? cat.gratis.features : {} }]
      .concat(lista.map(function (p) { return { nome: p.name, limits: p.limits || {}, recursos: p.recursos || {}, plano: p }; }));
    return '<p class="subtitulo-form">' + (cat.assinaturasAbertas ? "PLANOS" : "PLANOS EM PREPARAÇÃO") + '</p>' +
      (opcoes.length > 1 ? '<div class="periodos" role="group" aria-label="Período da cobrança">' + opcoes.map(function (o) {
        return '<button type="button" class="btn btn-small ' + (o === meses ? "btn-primary" : "btn-ghost") + ' js-periodo" data-meses="' + o + '" aria-pressed="' + (o === meses) + '">' +
          (o === 1 ? "Mensal" : o === 12 ? "Anual" : o + " meses") + '</button>';
      }).join("") + '</div>' : "") +
      '<div class="tabela-rolagem"><table class="tabela-planos"><thead><tr><th><span class="so-leitor">Recurso</span></th>' + colunas.map(function (c) {
        return '<th scope="col">' + E(c.nome) + '<small>' + (c.plano ? E(dvPreco(c.plano.price_cents, c.plano.currency)) + periodo(c.plano.frequency_months) : "Grátis") + '</small></th>';
      }).join("") + '</tr></thead><tbody>' +
      LIMITES.map(function (l) { return '<tr><th scope="row">' + l[1] + '</th>' + colunas.map(function (c) { return '<td>' + valor(l[0], c.limits[l[0]]) + '</td>'; }).join("") + '</tr>'; }).join("") +
      RECURSOS.map(function (r) { return '<tr><th scope="row">' + r[1] + '</th>' + colunas.map(function (c) { return '<td>' + (c.recursos[r[0]] ? "Sim" : "Não") + '</td>'; }).join("") + '</tr>'; }).join("") +
      '<tr><th></th>' + colunas.map(function (c) {
        if (!c.plano) return '<td></td>';
        if (cobrando) return '<td>' + (s.plan.id === c.plano.id ? '<span class="selo selo-ok">SEU PLANO</span>' : "") + '</td>';
        if (!cat.assinaturasAbertas) return '<td><span class="selo selo-mudo">EM BREVE</span></td>';
        return '<td><button type="button" class="btn btn-gold btn-small js-assinar" data-plano="' + E(c.plano.id) + '"' + '>Assinar</button></td>';
      }).join("") + '</tr></tbody></table></div>' +
      (cobrando ? '<p class="guilda-nota">Para trocar de plano, cancele o atual e assine o novo. O novo só começa a cobrar quando o período já pago terminar.</p>' : "");
  }

  /* o = { api, confirmar, aoMudar } */
  window.dvAssinatura = async function (alvo, o) {
    var meses = 1, dados, cat;
    async function carregar() {
      var r = await Promise.all([o.api("/v1/me/billing", { auth: true }), o.api("/v1/guild/plans", { auth: false })]);
      dados = r[0].billing; cat = r[1]; desenhar();
    }
    function desenhar() {
      var s = dados.subscription, acoes = [];
      var checkout = s && dvUrlSegura(s.checkoutUrl), pagar = s && dvUrlSegura(s.payUrl);
      if (checkout) acoes.push('<a class="btn btn-primary btn-small" href="' + E(checkout) + '">Concluir pagamento</a>');
      if (pagar) acoes.push('<a class="btn btn-primary btn-small" href="' + E(pagar) + '" target="_blank" rel="noopener noreferrer">Regularizar pagamento</a>');
      if (s && s.canCancel) acoes.push('<button type="button" class="btn btn-ghost btn-small js-cancelar">' + (s.status === "awaiting_payment" ? "Desistir" : "Cancelar assinatura") + '</button>');
      if (s) acoes.push('<button type="button" class="mini-btn js-sync">Atualizar status</button>');
      alvo.innerHTML = '<div class="guilda-status">' + situacao(dados) + '</div>' +
        (acoes.length ? '<div class="form-acoes" style="justify-content:flex-start;margin-bottom:18px">' + acoes.join("") + '</div>' : "") +
        uso(dados) + (cat.assinaturasAbertas ? "" : emConstrucao(cat)) + planos(cat, dados, meses) + faturas(dados) +
        (!cat.assinaturasAbertas && !s ? "" : '<p class="guilda-nota">Pagamento com cartão em página segura do Asaas; o DiceVTT não vê nem guarda os dados do seu cartão. ' +
        'Você pode cancelar quando quiser e usa o plano até o fim do período pago. Campanhas salvas no seu computador nunca dependem da assinatura.</p>');
      alvo.querySelectorAll(".js-periodo").forEach(function (b) { b.addEventListener("click", function () { meses = Number(b.dataset.meses); desenhar(); }); });
      alvo.querySelectorAll(".js-assinar").forEach(function (b) { b.addEventListener("click", function () { assinar(b); }); });
      var c = alvo.querySelector(".js-cancelar"), y = alvo.querySelector(".js-sync");
      if (c) c.addEventListener("click", cancelar);
      if (y) y.addEventListener("click", function () { sincronizar(y); });
    }
    async function assinar(b) {
      b.disabled = true; b.textContent = "Abrindo…";
      try {
        var r = await o.api("/v1/guild/subscribe", { metodo: "POST", corpo: { planoId: b.dataset.plano }, auth: true });
        if (typeof track === "function") track("begin_checkout", { item_id: b.dataset.plano, item_category: "guilda" });
        location.href = dvUrlSegura(r.checkoutUrl);
      } catch (e) { dvToast(e.message, "erro"); b.disabled = false; b.textContent = "Assinar"; }
    }
    async function sincronizar(b) {
      b.disabled = true; b.textContent = "Consultando…";
      try { var r = await o.api("/v1/guild/sync", { metodo: "POST", auth: true }); await carregar(); o.aoMudar(r.guilda); dvToast("Status atualizado.", "ok"); }
      catch (e) { dvToast(e.message, "erro"); b.disabled = false; b.textContent = "Atualizar status"; }
    }
    function cancelar() {
      var aberta = dados.subscription.status === "awaiting_payment";
      o.confirmar({
        titulo: aberta ? "Desistir da assinatura?" : "Cancelar a assinatura?",
        texto: aberta ? "O pagamento aberto será fechado e nada será cobrado." : "Não haverá novas cobranças. Você continua usando o plano até o fim do período que já foi pago. Nada é apagado.",
        botao: aberta ? "Desistir" : "Cancelar assinatura", perigo: true,
        acao: async function () { var r = await o.api("/v1/guild/cancel", { metodo: "POST", auth: true }); await carregar(); o.aoMudar(r.guilda); dvToast("Pronto.", "ok"); }
      });
    }
    try { await carregar(); } catch (e) { alvo.innerHTML = '<p class="status-msg is-error">' + E(e.message) + '</p>'; }
  };
})();
