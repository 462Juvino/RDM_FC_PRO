// js/escalacao.js

const ligaLogada = localStorage.getItem('treinadorLiga');
const userLogado = localStorage.getItem('treinadorUsuario');

if (!ligaLogada || !userLogado) window.location.href = "index.html";

let dadosUsuario = {};
let elencoCompleto = {};
let titulares = new Array(11).fill(null);
let slotSelecionado = null;
let slotSelecionadoSigla = null;
let indiceSlotGlobal = 0;

// Rodada atual (para o badge de lesionado: lesionado_ate_rodada >= rodada).
window.rodadaAtualEscalacao = 1;

window.addEventListener('DOMContentLoaded', () => {
    db.ref(`ligas/${ligaLogada}/calendario/rodadaAtual`).once('value').then(snap => {
        window.rodadaAtualEscalacao = snap.val() || 1;
    }).catch(() => {});
    db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}`).once('value').then(snapshot => {
        dadosUsuario = snapshot.val() || {};

        let timeSeguro = dadosUsuario.timeAtual || "Sem Clube";
        if(timeSeguro === "Sem Clube") return window.location.href = "dashboard.html";

        document.getElementById('nome-treinador').innerText = dadosUsuario.nome || "Treinador";
        document.getElementById('nome-time').innerText = timeSeguro.replace(/_/g, ' ');

        // Carrega táticas salvas
        if(dadosUsuario.formacao) document.getElementById('select-formacao').value = dadosUsuario.formacao;
        if(dadosUsuario.estilo) document.getElementById('select-estilo').value = dadosUsuario.estilo;
        if(dadosUsuario.mentalidade) document.getElementById('select-mentalidade').value = dadosUsuario.mentalidade;

        if(dadosUsuario.titulares) {
            titulares = Array.from({length: 11}, (_, i) => dadosUsuario.titulares[i] || null);
        } else {
            titulares = new Array(11).fill(null);
        }

        desenharCampinho(false);
        carregarElenco(timeSeguro);
        // STATUS 18:59
        setTimeout(()=>{
          const el = document.getElementById('forca-time');
          if(!el) return;
          const ultima = dadosUsuario.ultima_escalacao_confirmada? new Date(dadosUsuario.ultima_escalacao_confirmada) : null;
          const div = document.createElement('div');
          div.id='status-escalacao';
          div.style.cssText='font-size:11px;margin-top:6px;padding:6px;border-radius:4px;text-align:center;';
          if(!ultima || ultima.toDateString()!==new Date().toDateString() || (ultima.getHours()+ultima.getMinutes()/60)>=18.983){
            div.style.background='rgba(220,53,69,0.15)'; div.style.color='#dc3545'; div.style.border='1px solid #dc3545';
            div.innerHTML='⚠️ Não confirmado hoje até 18:59 → -15% no jogo da noite';
          } else {
            div.style.background='rgba(0,184,83,0.15)'; div.style.color='#00b853'; div.style.border='1px solid #00b853';
            div.innerHTML=`✅ Confirmado às ${ultima.getHours()}:${String(ultima.getMinutes()).padStart(2,'0')} → 100%`;
          }
          el.parentNode.appendChild(div);
        },800);
    }).catch(e => {
        console.error(e);
        alert("Erro ao carregar dados. Tente atualizar a página.");
    });
});

function carregarElenco(nomeTime) {
    // 🟢 NOVO: Busca Agentes Livres também e limpa duplicados
    Promise.all([
        db.ref(`banco_global_times/${nomeTime}/jogadores`).once('value'),
        db.ref(`banco_global_times/Agentes_Livres_${ligaLogada}/jogadores`).once('value')
    ]).then(([snapElenco, snapAgentes]) => {
        elencoCompleto = snapElenco.val() || {};
        let agentesLivres = snapAgentes.val() || {};
        // Se o jogador já tá no seu time, apaga dos Livres pra não travar
        let updatesFix = {};
        for(let id in elencoCompleto){
            if(agentesLivres[id]){
                updatesFix[`banco_global_times/Agentes_Livres_${ligaLogada}/jogadores/${id}`] = null;
                delete agentesLivres[id];
                console.log(`🧹 Limpando duplicado ${id} dos Agentes Livres`);
            }
        }
        if(Object.keys(updatesFix).length>0){
            db.ref().update(updatesFix);
        }
        window.bancoAgentesLivresGlobal = agentesLivres;

        // --- LÓGICA INTELIGENTE DE ESCALAÇÃO E VENDAS ---
        let precisaSalvar = false;

        // 1. Limpa os jogadores que foram vendidos, no CT, nos Agentes Livres, expulso ou 3 amarelos
        for (let i = 0; i < titulares.length; i++) {
            let idT = titulares[i];
            if(!idT) continue;
            let taNoCT = dadosUsuario.ct_ativo && dadosUsuario.ct_ativo.id_jogador === idT;
            let jog = elencoCompleto[idT];
            let estaNosAgentes = agentesLivres[idT]!== undefined;
            let estaSuspenso = false;
            if(jog){
                if(jog.suspenso || jog.expulso) estaSuspenso = true;
                else if((jog.cartoes_amarelos||0) >= 3) estaSuspenso = true;
                else if(jog.suspensao_rodadas && jog.suspensao_rodadas > 0) estaSuspenso = true;
            }
            if (!jog || taNoCT || estaNosAgentes || estaSuspenso) {
                titulares[i] = null;
                precisaSalvar = true;
            }
        }

        // 2. Preenche os buracos automaticamente com os melhores reservas
        if (Object.keys(elencoCompleto).length > 0) {
            let todosJogadores = Object.keys(elencoCompleto).map(id => ({ id, ...elencoCompleto[id] }));

            // Ordena os jogadores por Força Total (OVR)
            todosJogadores.sort((a, b) => {
                let ovrA = a.atributos.ataque + a.atributos.defesa + a.atributos.forca + a.atributos.velocidade + a.atributos.habilidade;
                let ovrB = b.atributos.ataque + b.atributos.defesa + b.atributos.forca + b.atributos.velocidade + b.atributos.habilidade;
                return ovrB - ovrA;
            });

            // Tira da lista quem já é titular pra não duplicar
            let reservas = todosJogadores.filter(j => !titulares.includes(j.id));

            // A) Garante o Goleiro no Slot 10 se faltar
            if (titulares[10] === null) {
                let goleiroIndex = reservas.findIndex(j => j.posicoes.p === "Goleiro" || j.posicoes.s === "Goleiro");
                if (goleiroIndex !== -1) {
                    titulares[10] = reservas[goleiroIndex].id;
                    reservas.splice(goleiroIndex, 1);
                    precisaSalvar = true;
                } else if (reservas.length > 0) {
                    // Se não tem goleiro reserva, improvisa o melhor jogador de linha no gol
                    titulares[10] = reservas[0].id;
                    reservas.shift();
                    precisaSalvar = true;
                }
            }

            // B) Preenche os jogadores de linha faltantes (Slots 0 a 9)
            for (let i = 0; i < 10; i++) {
                if (titulares[i] === null && reservas.length > 0) {
                    titulares[i] = reservas[0].id;
                    reservas.shift();
                    precisaSalvar = true;
                }
            }
        }

        if (precisaSalvar) {
            // Salva no banco de dados silenciosamente a nova formação com os reservas cobrindo buracos
            db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}/titulares`).set(titulares);
        }
        // ---------------------------------------

        // Renderiza a tabela e recalcula os nomes no campinho agora que os dados chegaram
        renderizarTabela();
        for(let i=0; i < titulares.length; i++) atualizarVisualSlot(i);
        calcularForcaTime();

        // SELO DE CONFIRMAÇÃO - AGORA DENTRO DA PRANCHETA, NÃO NO TOPO
        setTimeout(()=>{
          let old = document.getElementById('status-escalacao');
          if(old) old.remove();
          const ultima = dadosUsuario.ultima_escalacao_confirmada? new Date(dadosUsuario.ultima_escalacao_confirmada) : null;
          const hoje = new Date();
          const pendente =!ultima || ultima.toDateString()!==hoje.toDateString() || (ultima.getHours()+ultima.getMinutes()/60)>=18.983;
          let container = document.getElementById('area-status-escalacao');
          if(!container){
            container = document.createElement('div');
            container.id='area-status-escalacao';
            container.style.cssText='margin:10px 0; display:flex; justify-content:flex-start;';
            let btnSalvar = document.querySelector('button[onclick=\"salvarEscalacao()\"]') || document.getElementById('btn-salvar-tatica');
            if(btnSalvar && btnSalvar.parentNode) btnSalvar.parentNode.insertBefore(container, btnSalvar.nextSibling);
            else document.body.appendChild(container);
          }
          container.innerHTML = pendente
            ? `<span id="status-escalacao" style="background:rgba(220,53,69,0.15); color:#dc3545; border:1px solid #dc3545; padding:6px 10px; border-radius:20px; font-size:11px; font-weight:bold;">⚠️ Não confirmado hoje -15% até 18:59</span>`
            : `<span id="status-escalacao" style="background:rgba(0,184,83,0.15); color:#00b853; border:1px solid #00b853; padding:6px 10px; border-radius:20px; font-size:11px; font-weight:bold;">✅ Confirmado às ${ultima.getHours()}:${String(ultima.getMinutes()).padStart(2,'0')} → 100%</span>`;
        },500);

    }).catch(erro => {
        console.error("Erro ao buscar elenco:", erro);
        document.getElementById('tabela-jogadores').innerHTML = `<tr><td colspan="8" style="color: #dc3545; padding: 20px;">❌ Falha na conexão com o servidor.</td></tr>`;
    });
}

function desenharCampinho(resetarTitulares = true) {
    const selectFormacao = document.getElementById('select-formacao');
    const formacao = selectFormacao ? selectFormacao.value : "4-4-2";
    const campinho = document.getElementById('campinho');
    const linhas = formacao.split('-');

    if (resetarTitulares) {
        titulares = new Array(11).fill(null);
    }

    slotSelecionado = null;
    slotSelecionadoSigla = null;
    indiceSlotGlobal = 0;

    let htmlCampinho = `
        <div class="linha-tatica">${gerarBolinhas(linhas[2] || 2, "ATA")}</div>
        <div class="linha-tatica">${gerarBolinhas(linhas[1] || 4, "MEI")}</div>
        <div class="linha-tatica">${gerarBolinhas(linhas[0] || 4, "DEF")}</div>
        <div class="linha-tatica" style="justify-content: center;">${gerarBolinhas(1, "GOL")}</div>
    `;

    if(campinho) campinho.innerHTML = htmlCampinho;

    for(let i=0; i < titulares.length; i++) {
        atualizarVisualSlot(i);
    }

    calcularForcaTime();
    renderizarTabela();
}

function gerarBolinhas(qtd, siglaBase) {
    let html = "";
    for(let i=0; i < parseInt(qtd); i++) {
        let index = indiceSlotGlobal++;
        html += `
            <div class="jogador-campo" id="slot-${index}" onclick="selecionarSlot(${index}, '${siglaBase}')">
                <span id="sigla-${index}" data-setor="${siglaBase}">${siglaBase}</span>
                <span class="nome-lbl" id="lbl-${index}">Vazio</span>
            </div>`;
    }
    return html;
}

function salvarEscalacao() {
    // 🔒 TRAVA DE SEGURANÇA: Garante que só salva se o array tiver os 11 exatos!
    const escalados = titulares.filter(id => id !== null && id !== undefined && id !== "");

    if (escalados.length < 11) {
        alert(`🚨 Tática Incompleta!\n\nVocê tem apenas ${escalados.length} jogador(es) no campo.\nArraste/clique nos jogadores do painel direito para preencher as ${11 - escalados.length} vaga(s) vazia(s) antes de salvar.`);
        return;
    }

    db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}`).update({
        titulares: titulares,
        formacao: document.getElementById('select-formacao').value || "4-4-2",
        estilo: document.getElementById('select-estilo').value || "Posse de Bola",
        mentalidade: document.getElementById('select-mentalidade').value || "Moderado",
        forcaAtual: parseInt(document.getElementById('forca-time').innerText || "0"),
        ultima_escalacao_confirmada: new Date().toISOString(),
        escalacao_dia: new Date().toISOString().split('T')[0]
    }).then(() => alert("✅ Tática, Estilo e Mentalidade salvas com sucesso!"))
      .catch(erro => alert("Erro ao salvar: " + erro.message));
}

function selecionarSlot(index, sigla) {
    if(slotSelecionado === index) {
        document.getElementById(`slot-${index}`).style.borderColor = 'var(--verde-campo)';
        document.getElementById(`slot-${index}`).style.boxShadow = 'none';
        slotSelecionado = null;
        slotSelecionadoSigla = null;
        renderizarTabela();
        return;
    }

    document.querySelectorAll('.jogador-campo').forEach(el => {
        el.style.borderColor = 'var(--verde-campo)';
        el.style.boxShadow = 'none';
    });

    const slot = document.getElementById(`slot-${index}`);
    if(slot) {
        slot.style.borderColor = '#ff8c00';
        slot.style.boxShadow = '0 0 10px #ff8c00';
    }

    slotSelecionado = index;
    slotSelecionadoSigla = sigla;

    renderizarTabela();
}

function escalarJogador(idJogador) {
    if (slotSelecionado === null) {
        return alert("TÁTICA: Clique em uma posição vazia no campinho primeiro!");
    }

    // 🟢 BLOQUEIOS: Agentes Livres, CT, Suspenso
    let j = elencoCompleto[idJogador];
    if(window.bancoAgentesLivresGlobal && window.bancoAgentesLivresGlobal[idJogador]){
        return alert(`🚫 ${j?.nome||'Jogador'} está nos Agentes Livres e não pode ser escalado!\n\nRemova-o dos Agentes Livres primeiro.`);
    }
    if(dadosUsuario.ct_ativo && dadosUsuario.ct_ativo.id_jogador === idJogador){
        return alert(`🚫 ${j?.nome||'Jogador'} está em treinamento no CT!`);
    }
    if(j){
        if(j.suspenso || j.expulso || (j.cartoes_amarelos||0)>=3 || (j.suspensao_rodadas||0)>0){
            let motivo = j.expulso?"EXPULSO":(j.cartoes_amarelos>=3?"3 AMARELOS":j.motivo_suspensao||"SUSPENSO");
            return alert(`🚫 ${j.nome} está ${motivo} e não pode ser escalado!`);
        }
    }

    let posicaoAntiga = titulares.indexOf(idJogador);
    if (posicaoAntiga !== -1) {
        titulares[posicaoAntiga] = null;
        atualizarVisualSlot(posicaoAntiga);
    }

    titulares[slotSelecionado] = idJogador;
    atualizarVisualSlot(slotSelecionado);

    const slotAtual = document.getElementById(`slot-${slotSelecionado}`);
    if(slotAtual) {
        slotAtual.style.borderColor = 'var(--verde-campo)';
        slotAtual.style.boxShadow = 'none';
    }

    slotSelecionado = null;
    slotSelecionadoSigla = null;

    calcularForcaTime();
    renderizarTabela();
}

function removerJogador(idJogador) {
    let index = titulares.indexOf(idJogador);
    if (index !== -1) {
        titulares[index] = null;
        atualizarVisualSlot(index);
        calcularForcaTime();
        renderizarTabela();
    }
}

function atualizarVisualSlot(index) {
    const lbl = document.getElementById(`lbl-${index}`);
    const sigla = document.getElementById(`sigla-${index}`);
    const idJogador = titulares[index];

    if(!lbl || !sigla) return;

    if (idJogador && elencoCompleto && elencoCompleto[idJogador]) {
        const jog = elencoCompleto[idJogador];
        const primeiroNome = (jog.nome || "Atleta").split(" ")[0];

        const pPrincipal = (jog.posicoes && jog.posicoes.p) ? jog.posicoes.p : "IND";

        lbl.innerText = primeiroNome;
        lbl.style.background = "#ff8c00";
        sigla.innerText = pPrincipal.substring(0,3).toUpperCase();
    } else {
        lbl.innerText = "Vazio";
        lbl.style.background = "rgba(0,0,0,0.8)";
        if(index === 10) sigla.innerText = "GOL";
        else if(index >= 6) sigla.innerText = "DEF";
        else if(index >= 2) sigla.innerText = "MEI";
        else sigla.innerText = "ATA";
    }
}

function renderizarTabela() {
    const tbody = document.getElementById('tabela-jogadores');
    if(!tbody) return;

    tbody.innerHTML = "";

    if(Object.keys(elencoCompleto).length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" style="padding: 20px; color: #dc3545;">⚠️ O seu clube não possui nenhum jogador cadastrado.</td></tr>`;
        return;
    }

    let posicoesFiltro = [];
    if (slotSelecionadoSigla === "GOL") posicoesFiltro = ["Goleiro"];
    else if (slotSelecionadoSigla === "DEF") posicoesFiltro = ["Zagueiro", "Lateral"];
    else if (slotSelecionadoSigla === "MEI") posicoesFiltro = ["Volante", "Meia"];
    else if (slotSelecionadoSigla === "ATA") posicoesFiltro = ["Atacante", "Ponta", "Centroavante"];

    let temAlguemNaLista = false;

    for (let id in elencoCompleto) {
        let j = elencoCompleto[id];

        let at = j.atributos || {ataque: 0, defesa: 0, forca: 0, velocidade: 0, habilidade: 0};
        let pos = j.posicoes || {p: 'Sem', s: 'Sem', t: 'Sem'};
        let fadiga = j.fadiga || 0;
        let corFadiga = fadiga<=9 ? "#00b853" : fadiga<=19 ? "#ffc107" : "#dc3545";
        let iconFadiga = fadiga<=9 ? "🔋" : fadiga<=19 ? "🟡" : "🔴";

        if (posicoesFiltro.length > 0) {
            let atendeFiltro = posicoesFiltro.includes(pos.p) ||
                               posicoesFiltro.includes(pos.s) ||
                               posicoesFiltro.includes(pos.t);

            if (!atendeFiltro) continue;
        }


        temAlguemNaLista = true;
        let estaEscalado = titulares.includes(id);
        let estaNoCT = (dadosUsuario.ct_ativo && dadosUsuario.ct_ativo.id_jogador === id);
        let estaNosAgentes = window.bancoAgentesLivresGlobal && window.bancoAgentesLivresGlobal[id];
        let estaLesionado = (j.lesionado_ate_rodada||0) >= (window.rodadaAtualEscalacao||1);
        let estaSuspenso = false;
        let motivoSusp = "";
        if(j.suspenso || j.expulso){ estaSuspenso=true; motivoSusp=j.expulso?"EXPULSO":"SUSPENSO"; }
        else if((j.cartoes_amarelos||0)>=3){ estaSuspenso=true; motivoSusp="3 AMARELOS"; }
        else if(j.suspensao_rodadas && j.suspensao_rodadas>0){ estaSuspenso=true; motivoSusp=j.suspensao_rodadas+"J SUSP"; }

        let btnHtml = "";
        if (estaLesionado) {
            btnHtml = `<span style="background: #dc3545; color: white; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; display: inline-block; width: 65px; text-align: center;">Lesionado 🚑</span>`;
        } else if (estaNoCT) {
            btnHtml = `<span style="background: #007bff; color: white; padding: 4px 8px; border-radius: 4px; font-size: 11px; font-weight: bold; display: inline-block; width: 65px; text-align: center;">No CT 🏋️</span>`;
        } else if (estaNosAgentes) {
            btnHtml = `<span style="background: #666; color: white; padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: bold; display: inline-block; width: 65px; text-align: center;">Ag. Livres</span>`;
        } else if (estaSuspenso) {
            btnHtml = `<span style="background: #dc3545; color: white; padding: 4px 8px; border-radius: 4px; font-size: 10px; font-weight: bold; display: inline-block; width: 65px; text-align: center;">${motivoSusp} 🚫</span>`;
        } else if (estaEscalado) {
            btnHtml = `<button class="btn-remover" onclick="removerJogador('${id}')" style="width: 65px;">Remover</button>`;
        } else {
            btnHtml = `<button class="btn-escalar" onclick="escalarJogador('${id}')" style="width: 65px;">Escalar</button>`;
        }

        let ovr = Math.round((at.ataque + at.defesa + at.forca + at.velocidade + at.habilidade)/5);
        let corOVR = ovr>=85? '#ffd700' : ovr>=75? '#00b853' : ovr>=65? '#fff' : '#aaa';
        let fad = j.fadiga||0;
        let corFis = fad>=20? '#dc3545' : fad>=10? '#ffc107' : '#00b853';
        let txtFis = fad===0? '100%' : `${Math.max(0,100-Math.round(fad*1.5))}%`;
        let iconFis = fad>=20? '🟥' : fad>=10? '🟨' : '🟩';

        tbody.innerHTML += `
            <tr style="${estaEscalado ? 'opacity: 0.5;' : (estaNoCT ? 'opacity: 0.6; background: rgba(0, 123, 255, 0.15);' : '')}">
                <td style="text-align: left; font-weight: bold; color: ${estaNoCT ? '#007bff' : 'white'};">
                    ${btnHtml} <span style="margin-left:5px; font-size: 13px;">${j.nome || 'Desconhecido'}</span>
                </td>
                <td style="font-size: 12px;">${pos.p}</td>
                <td style="font-weight:bold; color:${corOVR}; font-size:13px; background:rgba(0,0,0,0.3); border-radius:4px;">${ovr}</td>
                <td style="font-size:11px; color:${corFis}; font-weight:bold;" title="Fadiga: ${fad}">${iconFis} ${txtFis}</td>
                <td style="font-size: 12px;">${at.ataque}</td>
                <td style="font-size: 12px;">${at.defesa}</td>
                <td style="font-size: 12px;">${at.forca}</td>
                <td style="font-size: 12px;">${at.velocidade}</td>
                <td style="color: var(--verde-campo); font-weight: bold; font-size: 12px;">${at.habilidade}</td>
            </tr>
        `;
    }

    if(!temAlguemNaLista && slotSelecionadoSigla) {
        tbody.innerHTML = `
            <tr><td colspan="8" style="padding: 20px; color: #ff8c00;">
                Nenhum atleta na posição. Improvise um jogador!<br>
                <button onclick="limparFiltroDeEmergencia()" style="margin-top:10px; padding: 6px 12px; background: transparent; border: 1px solid #ff8c00; color: #ff8c00; border-radius: 4px; cursor: pointer;">Ver Todo o Elenco</button>
            </td></tr>`;
    }
}

function limparFiltroDeEmergencia() {
    slotSelecionadoSigla = null;
    renderizarTabela();
}

function calcularForcaTime() {
    let forcaReal = 0;
    let escaladosCount = 0;
    let improvisados = 0;

    for (let i = 0; i < titulares.length; i++) {
        let idJogador = titulares[i];

        if (idJogador && elencoCompleto && elencoCompleto[idJogador]) {
            let jog = elencoCompleto[idJogador];
            let at = jog.atributos || {ataque: 0, defesa: 0, forca: 0, velocidade: 0, habilidade: 0};
            let pos = jog.posicoes || {p: 'IND', s: 'IND', t: 'IND'};

            let overall = at.ataque + at.defesa + at.forca + at.velocidade + at.habilidade;

            const siglaElemento = document.getElementById(`sigla-${i}`);
            if (siglaElemento) {
                // O setor vem do data-setor: o texto da sigla vira a abreviatura
                // da posição (ZAG/LAT/VOL/CEN/PON) e não pode ser lido como setor.
                let setor = siglaElemento.dataset.setor || siglaElemento.innerText;
                let posicoesJogador = [pos.p, pos.s, pos.t];
                let taNaPosicaoCerta = false;

                if (setor === "GOL" && posicoesJogador.includes("Goleiro")) taNaPosicaoCerta = true;
                if (setor === "DEF" && (posicoesJogador.includes("Zagueiro") || posicoesJogador.includes("Lateral"))) taNaPosicaoCerta = true;
                if (setor === "MEI" && (posicoesJogador.includes("Volante") || posicoesJogador.includes("Meia"))) taNaPosicaoCerta = true;
                if (setor === "ATA" && (posicoesJogador.includes("Atacante") || posicoesJogador.includes("Ponta") || posicoesJogador.includes("Centroavante"))) taNaPosicaoCerta = true;

                if (!taNaPosicaoCerta) {
                    overall = Math.floor(overall * 0.7);
                    improvisados++;
                }
            }

            forcaReal += overall;
            escaladosCount++;
        }
    }

    const placarForca = document.getElementById('forca-time');
    if(!placarForca) return;

    placarForca.innerText = forcaReal;

    if (escaladosCount < 11) {
        placarForca.style.color = "#ff8c00";
    } else if (improvisados > 0) {
        placarForca.style.color = "#dc3545";
        placarForca.title = `${improvisados} jogador(es) improvisado(s)!`;
    } else {
        placarForca.style.color = "#00b853";
        placarForca.title = "Time ideal!";
    }
}

// CONTROLE DO MENU MOBILE OTIMIZADO
function toggleMenu() {
    const sidebar = document.querySelector('.sidebar');
    const menuAberto = sidebar.classList.toggle('aberta');

    // Adiciona uma classe ao body para fazer o fundo escurecer
    if (menuAberto) {
        document.body.classList.add('menu-aberto');
    } else {
        document.body.classList.remove('menu-aberto');
    }
}

// Fecha o menu se o cara tocar no fundo escuro ou em um botão do próprio menu
document.addEventListener('click', (e) => {
    const sidebar = document.querySelector('.sidebar');

    // Se a tela for pequena, e o menu tá aberto...
    if (window.innerWidth <= 768 && sidebar && sidebar.classList.contains('aberta')) {
        // Se ele tocou em qualquer botão de ir pra outra página (tag A ou tag BUTTON)...
        if (e.target.tagName === 'BUTTON' && !e.target.classList.contains('btn-menu')) {
            sidebar.classList.remove('aberta');
            document.body.classList.remove('menu-aberto');
        }

        // Se ele tocou fora do menu (no fundo escuro ou no X)
        if (!e.target.closest('.sidebar') && !e.target.closest('.btn-menu')) {
            sidebar.classList.remove('aberta');
            document.body.classList.remove('menu-aberto');
        }
    }
});
function deslogar() {
    localStorage.removeItem('treinadorLiga');
    localStorage.removeItem('treinadorUsuario');
    window.location.href = "index.html";
}