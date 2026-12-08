// js/perfil.js

const ligaLogada = localStorage.getItem('treinadorLiga');
const userLogado = localStorage.getItem('treinadorUsuario');

if (!ligaLogada || !userLogado) window.location.href = "index.html";

let dadosUsuario = {};
let TETO_PONTOS = 300; // Começa em 300
let meuProPlayer = null;

window.addEventListener('DOMContentLoaded', async () => {
    try {
        const snapUser = await db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}`).once('value');
        dadosUsuario = snapUser.val();

        if(!dadosUsuario) return window.location.href = "index.html";

        document.getElementById('nome-treinador').innerText = dadosUsuario.nome;
        document.getElementById('nome-time').innerText = dadosUsuario.timeAtual !== "Sem Clube" ? dadosUsuario.timeAtual.replace(/_/g, ' ') : "Sem Clube";

        checarMeuProPlayer();
        carregarAvaliacoesPendentes();
        carregarHistoricoCampeoes();
        verificarEConquistar();
    } catch (e) { console.error(e); }
});

// ========================================================
// 0. CARREGAR HALL DA FAMA (HISTÓRICO)
// ========================================================
// 🏆 SISTEMA DE CONQUISTAS - VICIANTE
const CONQUISTAS_BASE = {
  primeira_vitoria: { nome: "Primeira Vitória", desc: "Venceu a primeira partida", icone: "🥇", bonus: 500000 },
  streak_3: { nome: "Embalado", desc: "3 vitórias seguidas", icone: "🔥", bonus: 1000000 },
  streak_7_dias: { nome: "Viciado", desc: "7 dias logando", icone: "📅", bonus: 1500000 },
  venda_10m: { nome: "Vendedor Nato", desc: "Vendeu por +10M", icone: "💰", bonus: 0 },
  comprou_10: { nome: "Comprador Compulsivo", desc: "10 compras no mercado", icone: "🛒", bonus: 0 },
  pro_criado: { nome: "Pai da Base", desc: "Criou seu PRO Player", icone: "👶", bonus: 2000000 },
  pro_ovr10: { nome: "Lenda Viva", desc: "Seu PRO chegou no OVR 10", icone: "⭐", nome_real: "Rafael Batista (PRO)", bonus: 5000000 },
  campeao_a: { nome: "Campeão Série A", desc: "Ganhou a Série A", icone: "🏆", bonus: 10000000 },
  campeao_copa: { nome: "Rei da Copa", desc: "Ganhou a Copa", icone: "🏆", bonus: 7000000 },
  goleada: { nome: "Goleada Histórica", desc: "Venceu por 4+ gols", icone: "⚽", bonus: 1000000 },
  time_100: { nome: "Time Galáctico", desc: "Força do time > 100", icone: "📈", bonus: 2000000 }
};

async function verificarEConquistar(){
  let snap = await db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}`).once('value');
  let u = snap.val()||{};
  let conquistas = u.conquistas || {};
  let novas = [];

  function unlock(id){
    if(conquistas[id]) return;
    conquistas[id] = {...CONQUISTAS_BASE[id], data: new Date().toISOString() };
    novas.push(CONQUISTAS_BASE[id]);
  }

  if((u.vitorias||0) >= 1) unlock('primeira_vitoria');
  if((u.sequencia_vitorias||0) >= 3) unlock('streak_3');
  if((u.streak||0) >= 7) unlock('streak_7_dias');
  if((u.total_vendas_valor||0) >= 10000000) unlock('venda_10m');
  if((u.total_compras||0) >= 10) unlock('comprou_10');
  if(meuProPlayer) unlock('pro_criado');
  // OVR do PRO na escala normal (1-13): ovr_final é a soma (~300), divide por 30.
  let proOvrNormal = 0;
  if(meuProPlayer){
    let somaPro = meuProPlayer.ovr_final ? meuProPlayer.ovr_final
      : ((meuProPlayer.atributos_base?.ataque||0)+(meuProPlayer.atributos_base?.defesa||0)+(meuProPlayer.atributos_base?.forca||0)+(meuProPlayer.atributos_base?.velocidade||0)+(meuProPlayer.atributos_base?.habilidade||0));
    proOvrNormal = somaPro / 30;
  }
  if(proOvrNormal >= 10) unlock('pro_ovr10');
  if((u.titulos_serie_a||0) >= 1) unlock('campeao_a');
  if((u.titulos_copa||0) >= 1) unlock('campeao_copa');
  if((u.maior_goleada||0) >= 4) unlock('goleada');
  if((u.forcaAtual||0) >= 100) unlock('time_100');

  if(novas.length>0){
    let bonusTotal = novas.reduce((s,c)=>s+(c.bonus||0),0);
    let updates = { conquistas: conquistas };
    if(bonusTotal>0) updates.caixaClube = (u.caixaClube||0)+bonusTotal;
    await db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}`).update(updates);
    novas.forEach(c=>{
      alert(`🏆 CONQUISTA DESBLOQUEADA!\n${c.icone} ${c.nome}\n${c.desc}${c.bonus?`\n+${c.bonus.toLocaleString('pt-BR')}`:''}`);
    });
  }
  renderConquistas(conquistas);
}

function renderConquistas(conquistas){
  let div = document.getElementById('lista-conquistas');
  if(!div) return;
  let ids = Object.keys(CONQUISTAS_BASE);
  let html = "";
  ids.forEach(id=>{
    let tem = conquistas[id];
    let base = CONQUISTAS_BASE[id];
    html += `<div style="background:${tem?'#1a3a1a':'#111'}; border:1px solid ${tem?'#00b853':'#333'}; border-radius:8px; padding:10px; text-align:center; opacity:${tem?'1':'0.4'};">
      <div style="font-size:28px;">${base.icone}</div>
      <div style="font-size:12px; font-weight:bold; color:${tem?'#00ff88':'#888'};">${base.nome}</div>
      <div style="font-size:10px; color:#aaa;">${base.desc}</div>
      ${tem?`<div style="font-size:9px; color:#00b853; margin-top:4px;">✅ ${new Date(tem.data).toLocaleDateString()}</div>`:''}
    </div>`;
  });
  div.innerHTML = html;
  document.getElementById('total-conquistas').innerText = `${Object.keys(conquistas||{}).length}/${ids.length}`;
}

function carregarHistoricoCampeoes() {
    db.ref(`ligas/${ligaLogada}/historico_campeoes`).on('value', snap => {
        const listaDiv = document.getElementById('lista-historico');
        const hist = snap.val();

        if (!hist) {
            listaDiv.innerHTML = `<div style="text-align: center; padding: 20px; color: #666;">Nenhum campeão registrado ainda. O livro da história está em branco!</div>`;
            return;
        }

        listaDiv.innerHTML = "";
        let html = "";

        // Inverte para os mais recentes ficarem no topo
        const temporadas = Object.keys(hist).reverse();

        temporadas.forEach(tempId => {
            let temporada = hist[tempId];
            let tituloSerieA = temporada.campeao_serie_a ? `🥇 SÉRIE A: <strong>${temporada.campeao_serie_a.treinador}</strong> (${temporada.campeao_serie_a.time})` : "";
            let tituloCopa = temporada.campeao_copa ? `🏆 COPA: <strong>${temporada.campeao_copa.treinador}</strong> (${temporada.campeao_copa.time})` : "";
            let tituloMundial = temporada.campeao_mundial ? `🌍 MUNDIAL: <strong>${temporada.campeao_mundial.treinador}</strong> (${temporada.campeao_mundial.time})` : "";

            html += `
                <div style="background: #1a1a1a; border: 1px solid #333; padding: 15px; border-radius: 8px; box-shadow: inset 0 0 10px rgba(0,0,0,0.5);">
                    <div style="color: #ff8c00; font-weight: bold; font-size: 16px; margin-bottom: 8px; border-bottom: 1px dashed #444; padding-bottom: 5px;">${temporada.nome_temporada || tempId}</div>
                    <div style="font-size: 14px; color: #ddd; display: flex; flex-direction: column; gap: 5px;">
                        ${tituloSerieA ? `<span>${tituloSerieA}</span>` : ''}
                        ${tituloCopa ? `<span>${tituloCopa}</span>` : ''}
                        ${tituloMundial ? `<span style="color: var(--verde-campo); margin-top: 5px;">${tituloMundial}</span>` : ''}
                    </div>
                </div>
            `;
        });
        listaDiv.innerHTML = html;
    });
}

// ========================================================
// 1. HELPER DOS BOTÕES DE MAIS E MENOS NO CELULAR
// ========================================================
window.ajustarSlider = function(id, delta, funcName, arg) {
    let el = document.getElementById(id);
    if(el) {
        let newVal = parseInt(el.value) + delta;
        if(newVal >= parseInt(el.min) && newVal <= parseInt(el.max)) {
            el.value = newVal;
            if(funcName === 'calcularPontos') calcularPontos();
            if(funcName === 'calcularPontosAvaliacao') calcularPontosAvaliacao(arg);
        }
    }
};

function gerarSlidersHTML(a, d, f, v, h, isAval = false, dono = "", mxA=90, mxD=90, mxF=90, mxV=90, mxH=90) {
    const func = isAval ? 'calcularPontosAvaliacao' : 'calcularPontos';
    const arg = isAval ? `'${dono}'` : '';
    const suf = isAval ? `_${dono}` : '';

    const makeRow = (lbl, val, id, max) => {
        let valorReal = Math.min(val, max);
        return `
        <div class="atributo-slider" style="margin-bottom: 12px; display: flex; align-items: center; gap: 5px;">
            <span style="width: 55px; font-size: 12px;">${lbl}:</span>
            <button onclick="ajustarSlider('${id}', -1, '${func}', ${arg || 'null'})" style="width:30px; height:30px; background:#444; border:none; color:white; border-radius:4px; font-weight:bold; font-size:16px;">-</button>
            <input type="range" id="${id}" min="10" max="${max}" value="${valorReal}" oninput="${func}(${arg})" style="flex:1;">
            <button onclick="ajustarSlider('${id}', 1, '${func}', ${arg || 'null'})" style="width:30px; height:30px; background:#444; border:none; color:white; border-radius:4px; font-weight:bold; font-size:16px;">+</button>
            <span id="val-${id}" style="width: 25px; text-align: right; color: #ff8c00; font-weight: bold;">${valorReal}</span>
        </div>`;
    };

    return makeRow('Ataque', a, `atr-atq${suf}`, mxA) +
           makeRow('Defesa', d, `atr-def${suf}`, mxD) +
           makeRow('Força',  f, `atr-for${suf}`, mxF) +
           makeRow('Veloc.', v, `atr-vel${suf}`, mxV) +
           makeRow('Habil.', h, `atr-hab${suf}`, mxH);
}

// ========================================================
// 2. CHECAGEM E RENDERIZAÇÃO DO PRO PLAYER
// ========================================================
function checarMeuProPlayer() {
    db.ref(`ligas/${ligaLogada}/pro_players/${userLogado}`).on('value', snap => {
        const box = document.getElementById('box-criar-player');

        if (snap.exists()) {
            meuProPlayer = snap.val();
            renderizarPainelEvolucao();
        } else {
            TETO_PONTOS = 300;
            box.innerHTML = `
                <h3 style="color: #ff8c00;">Forjar Promessa (Pro Player)</h3>
                <p style="font-size: 13px; color: #ccc;">Crie um jogador com <strong>300 pontos</strong>. Os técnicos da liga irão testá-lo e ajustar suas notas reais!</p>
                <input type="text" id="pro-nome" placeholder="Nome do Jogador" style="width: 100%; padding: 10px; background: #1a1a1a; border: 1px solid #555; color: white; border-radius: 6px; margin-bottom: 10px;">
                <select id="pro-posicao" style="width: 100%; padding: 10px; background: #1a1a1a; border: 1px solid #555; color: white; border-radius: 6px; margin-bottom: 15px;">
                    <option value="Atacante">Atacante</option>
                    <option value="Meia">Meia</option>
                    <option value="Volante">Volante</option>
                    <option value="Zagueiro">Zagueiro</option>
                    <option value="Lateral">Lateral</option>
                    <option value="Goleiro">Goleiro</option>
                </select>
                <div style="background: #111; padding: 15px; border-radius: 8px; border: 1px dashed #444; margin-bottom: 15px;">
                    <div style="display: flex; justify-content: space-between; margin-bottom: 10px;">
                        <span style="color: #aaa; font-size: 13px;">Pontos Disponíveis:</span>
                        <strong id="pontos-restantes" style="color: var(--verde-campo);">300</strong>
                    </div>
                    ${gerarSlidersHTML(60, 60, 60, 60, 60)}
                </div>
                <button onclick="salvarProPlayer(true)" style="background: var(--verde-campo); width: 100%; padding: 10px; border-radius: 6px; font-weight: bold; color: white; border: none; cursor: pointer;">Registrar Atleta</button>
            `;
            calcularPontos();
        }
    });
}

function renderizarPainelEvolucao() {
    const box = document.getElementById('box-criar-player');
    let at = meuProPlayer.atributos_base;

    let ovrCriacao = at.ataque + at.defesa + at.forca + at.velocidade + at.habilidade;

    let qtdVotos = 1;
    let sA = at.ataque, sD = at.defesa, sF = at.forca, sV = at.velocidade, sH = at.habilidade;

    if (meuProPlayer.avaliacoes) {
        for (let v in meuProPlayer.avaliacoes) {
            let av = meuProPlayer.avaliacoes[v];
            sA += av.ataque || 60; sD += av.defesa || 60;
            sF += av.forca || 60; sV += av.velocidade || 60; sH += av.habilidade || 60;
            qtdVotos++;
        }
    }

    let mxA = Math.round(sA / qtdVotos); let mxD = Math.round(sD / qtdVotos);
    let mxF = Math.round(sF / qtdVotos); let mxV = Math.round(sV / qtdVotos); let mxH = Math.round(sH / qtdVotos);

    let ovrAvaliado = mxA + mxD + mxF + mxV + mxH;

    let statusTxt = meuProPlayer.status === "mercado"
        ? `<p style="font-size: 13px; color: var(--verde-campo);">Atleta Ativo! Olheiros: <strong>${qtdVotos - 1}</strong> (OVR Dinâmico Ativado)</p>`
        : `<p style="font-size: 13px; color: #ccc;">Na Base! Olheiros: <strong>${qtdVotos - 1}</strong></p>`;

    box.innerHTML = `
        <h3 style="color: var(--verde-campo);">Acompanhe seu Craque: ${meuProPlayer.nome}</h3>
        ${statusTxt}
        <div style="background: #111; padding: 15px; border-radius: 8px; border: 1px dashed #444; margin-bottom: 15px;">

            <div style="display: flex; justify-content: space-between; border-bottom: 1px solid #333; padding-bottom: 5px; margin-bottom: 10px;">
                <span style="color: #aaa; font-size: 13px;">OVR Criação: <strong style="color: #fff;">${ovrCriacao}</strong></span>
                <span style="color: #aaa; font-size: 13px;">Média Atual (OVR): <strong style="color: var(--verde-campo);">${ovrAvaliado}</strong></span>
            </div>

            <div style="display: flex; flex-direction: column; gap: 8px; color: #ddd; font-size: 13px;">
                <div style="display:flex; justify-content:space-between;"><span>Ataque:</span> <span>Orig: ${at.ataque} <strong style="color:#ff8c00; margin-left:5px;">➔ ${mxA}</strong></span></div>
                <div style="display:flex; justify-content:space-between;"><span>Defesa:</span> <span>Orig: ${at.defesa} <strong style="color:#ff8c00; margin-left:5px;">➔ ${mxD}</strong></span></div>
                <div style="display:flex; justify-content:space-between;"><span>Força:</span> <span>Orig: ${at.forca} <strong style="color:#ff8c00; margin-left:5px;">➔ ${mxF}</strong></span></div>
                <div style="display:flex; justify-content:space-between;"><span>Velocidade:</span> <span>Orig: ${at.velocidade} <strong style="color:#ff8c00; margin-left:5px;">➔ ${mxV}</strong></span></div>
                <div style="display:flex; justify-content:space-between;"><span>Habilidade:</span> <span>Orig: ${at.habilidade} <strong style="color:#ff8c00; margin-left:5px;">➔ ${mxH}</strong></span></div>
            </div>
        </div>
        <p style="font-size: 11px; color: #666; text-align:center; margin-top: 10px;">A avaliação está permanentemente aberta. A média da comunidade continuará afetando os atributos do seu jogador!</p>
    `;
}

function calcularPontos() {
    const atq = parseInt(document.getElementById('atr-atq').value);
    const def = parseInt(document.getElementById('atr-def').value);
    const forca = parseInt(document.getElementById('atr-for').value);
    const vel = parseInt(document.getElementById('atr-vel').value);
    const hab = parseInt(document.getElementById('atr-hab').value);

    document.getElementById('val-atr-atq').innerText = atq;
    document.getElementById('val-atr-def').innerText = def;
    document.getElementById('val-atr-for').innerText = forca;
    document.getElementById('val-atr-vel').innerText = vel;
    document.getElementById('val-atr-hab').innerText = hab;

    const soma = atq + def + forca + vel + hab;
    const restantes = TETO_PONTOS - soma;

    const lblPontos = document.getElementById('pontos-restantes');
    lblPontos.innerText = restantes;
    lblPontos.style.color = restantes < 0 ? "#dc3545" : "var(--verde-campo)";
}

function salvarProPlayer(isNovo) {
    const lblPontos = parseInt(document.getElementById('pontos-restantes').innerText);
    if (lblPontos < 0) return alert(`Você ultrapassou o teto da comunidade! Remova ${Math.abs(lblPontos)} pontos.`);

    const atributosBase = {
        ataque: parseInt(document.getElementById('atr-atq').value),
        defesa: parseInt(document.getElementById('atr-def').value),
        forca: parseInt(document.getElementById('atr-for').value),
        velocidade: parseInt(document.getElementById('atr-vel').value),
        habilidade: parseInt(document.getElementById('atr-hab').value)
    };

    let objAtualizacao = { atributos_base: atributosBase };

    if (isNovo) {
        const nome = document.getElementById('pro-nome').value.trim();
        const pos = document.getElementById('pro-posicao').value;
        if (!nome) return alert("Dê um nome para a sua promessa!");

        objAtualizacao = { nome: nome, posicao: pos, criador: userLogado, criadorUid: (auth.currentUser && auth.currentUser.uid) || null, atributos_base: atributosBase, status: "avaliando", ajuste_concluido: false };
    } else {
        let qtdVotos = meuProPlayer.avaliacoes ? Object.keys(meuProPlayer.avaliacoes).length : 0;
        if (qtdVotos >= 3) {
            if(!confirm("Atenção! Seus atributos serão travados permanentemente na base de dados para ir a leilão. Confirmar?")) return;
            objAtualizacao.ajuste_concluido = true;
            objAtualizacao.status = "ativo";
        }
    }

    db.ref(`ligas/${ligaLogada}/pro_players/${userLogado}`).update(objAtualizacao).then(() => {
        alert("Atleta registrado com sucesso!");
    });
}

// ========================================================
// 2.5 SINO DE NOTIFICAÇÕES (perfil.html não carrega motor.js,
// onde vivem toggleNotificacoes/carregarNotificacoesGlobais)
// ========================================================
let dropdownAberto = false;
let isFallback = false;
function toggleNotificacoes() {
    dropdownAberto = !dropdownAberto;
    const drop = document.getElementById('dropdown-notificacoes');
    if(drop) drop.style.display = dropdownAberto ? 'block' : 'none';
}
async function carregarNotificacoesGlobais() {
    let badge = document.getElementById('badge-notificacao');
    let lista = document.getElementById('lista-notificacoes-drop');
    if(!badge || !lista) return;
    db.ref(`ligas/${ligaLogada}`).on('value', async snapLiga => {
        const ligaDados = snapLiga.val();
        if(!ligaDados) return;
        let countNotif = 0;
        let htmlNotif = "";
        if (ligaDados.pro_players) {
            let avaliacoesFaltando = 0;
            for (let dono in ligaDados.pro_players) {
                if (dono === userLogado) continue;
                let p = ligaDados.pro_players[dono];
                if (!p.avaliacoes || !p.avaliacoes[userLogado]) avaliacoesFaltando++;
            }
            if (avaliacoesFaltando > 0) {
                countNotif++;
                htmlNotif += `<div onclick="window.location.href='perfil.html'" style="background: #1a1a1a; padding: 10px; border-radius: 4px; border-left: 3px solid #00b853; cursor: pointer;"><strong style="color:#00b853; font-size:12px;">Olheiro Comunitário</strong><br><span style="color:#ccc; font-size:11px;">Você tem ${avaliacoesFaltando} promessa(s) para avaliar.</span></div>`;
            }
        }
        if (ligaDados.mercado_propostas) {
            let meuTimeId = ligaDados.usuarios && ligaDados.usuarios[userLogado] ? ligaDados.usuarios[userLogado].timeAtual : null;
            if (meuTimeId && meuTimeId !== "Sem Clube") {
                const snapMeuTime = await db.ref(`banco_global_times/${meuTimeId}/jogadores`).once('value');
                const meusJogadores = snapMeuTime.val() || {};
                let propostasRecebidas = 0;
                for (let idJogador in ligaDados.mercado_propostas) {
                    if (meusJogadores[idJogador]) propostasRecebidas += Object.keys(ligaDados.mercado_propostas[idJogador]).length;
                }
                if (propostasRecebidas > 0) {
                    countNotif++;
                    htmlNotif += `<div onclick="window.location.href='mercado.html'" style="background: #1a1a1a; padding: 10px; border-radius: 4px; border-left: 3px solid #ff8c00; cursor: pointer; margin-top: 5px;"><strong style="color:#ff8c00; font-size:12px;">Mercado da Bola</strong><br><span style="color:#ccc; font-size:11px;">O seu clube recebeu ${propostasRecebidas} oferta(s)!</span></div>`;
                }
            }
        }
        if (ligaDados.caixa_mensagens && ligaDados.caixa_mensagens[userLogado]) {
            let msgs = ligaDados.caixa_mensagens[userLogado];
            for (let m in msgs) {
                let msg = msgs[m];
                countNotif++;
                let cor = msg.tipo === 'sucesso' ? '#00b853' : '#dc3545';
                htmlNotif += `<div onclick="marcarMensagemLida('${m}')" style="background: #1a1a1a; padding: 10px; border-radius: 4px; border-left: 3px solid ${cor}; cursor: pointer; margin-top: 5px;"><strong style="color:${cor}; font-size:12px;">Retorno do Mercado</strong><br><span style="color:#ccc; font-size:11px;">${msg.texto}</span><div style="text-align:right; margin-top:4px;"><small style="color:#666;">Clique para apagar aviso</small></div></div>`;
            }
        }
        if (countNotif > 0) {
            if(!isFallback){ badge.style.display = 'block'; badge.innerText = countNotif; }
            lista.innerHTML = htmlNotif;
        } else {
            if(!isFallback){ badge.style.display = 'none'; }
            lista.innerHTML = isFallback? '' : `<span style="color:#888; font-size:12px;">Nenhuma novidade.</span>`;
        }
    });
}
window.marcarMensagemLida = function(idMsg) {
    db.ref(`ligas/${ligaLogada}/caixa_mensagens/${userLogado}/${idMsg}`).remove();
};
window.addEventListener('DOMContentLoaded', () => { carregarNotificacoesGlobais(); });

// ========================================================
// 3. COMUNIDADE: AVALIAÇÃO DETALHADA (MODAL)
// ========================================================
let proPlayersAvaliacao = {};

function carregarAvaliacoesPendentes() {
    db.ref(`ligas/${ligaLogada}/pro_players`).on('value', snap => {
        const listaDiv = document.getElementById('lista-avaliacoes');
        proPlayersAvaliacao = snap.val();

        if (!proPlayersAvaliacao) { listaDiv.innerHTML = `<div style="text-align: center; padding: 20px; color: #666;">Fila vazia.</div>`; return; }

        listaDiv.innerHTML = ""; let temPendente = false;

        for (let dono in proPlayersAvaliacao) {
            if (dono === userLogado) continue;
            let player = proPlayersAvaliacao[dono];
            if (player.avaliacoes && player.avaliacoes[userLogado]) continue;

            temPendente = true;

            listaDiv.innerHTML += `
                <div style="background: #2a2a2a; border: 1px solid #444; padding: 10px; border-radius: 6px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center;">
                    <div>
                        <strong style="color: #fff; font-size: 14px;">${player.nome}</strong><br>
                        <span style="font-size: 11px; color: #888;">Criador: @${dono} | Pos: ${player.posicao}</span>
                    </div>
                    <button onclick="abrirModalAvaliacao('${dono}')" style="background: var(--verde-campo); color: white; border: none; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-size: 11px; font-weight:bold;">Avaliar 🔎</button>
                </div>
            `;
        }

        if (!temPendente) {
            listaDiv.innerHTML = `<div style="text-align: center; padding: 20px; color: var(--verde-campo);">Você já avaliou todos os jogadores pendentes! ✔️</div>`;
        }
    });
}

function abrirModalAvaliacao(dono) {
    let player = proPlayersAvaliacao[dono];
    if(!player) return;

    document.getElementById('modal-nome-jogador').innerText = player.nome;
    document.getElementById('modal-pos-jogador').innerText = player.posicao;

    const at = player.atributos_base;
    document.getElementById('modal-sliders').innerHTML = gerarSlidersHTML(at.ataque, at.defesa, at.forca, at.velocidade, at.habilidade, true, dono);

    document.getElementById('btn-confirmar-aval').setAttribute('onclick', `enviarAvaliacaoDetalhada('${dono}')`);

    // Muda a interface para mostrar o limite do avaliador
    const lblPontos = document.getElementById('modal-pontos-restantes');
    if (lblPontos && lblPontos.previousElementSibling) {
        lblPontos.previousElementSibling.innerText = "Total Avaliado (Mín 270 / Máx 330):";
    }

    document.getElementById('modal-avaliacao').style.display = 'flex';
    calcularPontosAvaliacao(dono);
}

function fecharModalAvaliacao() {
    document.getElementById('modal-avaliacao').style.display = 'none';
}

function calcularPontosAvaliacao(dono) {
    const a = parseInt(document.getElementById(`atr-atq_${dono}`).value);
    const d = parseInt(document.getElementById(`atr-def_${dono}`).value);
    const f = parseInt(document.getElementById(`atr-for_${dono}`).value);
    const v = parseInt(document.getElementById(`atr-vel_${dono}`).value);
    const h = parseInt(document.getElementById(`atr-hab_${dono}`).value);

    document.getElementById(`val-atr-atq_${dono}`).innerText = a;
    document.getElementById(`val-atr-def_${dono}`).innerText = d;
    document.getElementById(`val-atr-for_${dono}`).innerText = f;
    document.getElementById(`val-atr-vel_${dono}`).innerText = v;
    document.getElementById(`val-atr-hab_${dono}`).innerText = h;

    const soma = a + d + f + v + h;
    const lbl = document.getElementById('modal-pontos-restantes');

    lbl.innerText = soma;
    // Fica vermelho se estourar pra menos de 270 ou mais de 330
    lbl.style.color = (soma < 270 || soma > 330) ? "#dc3545" : "var(--verde-campo)";
}

function enviarAvaliacaoDetalhada(dono) {
    let soma = parseInt(document.getElementById('modal-pontos-restantes').innerText);

    // Travas exclusivas do Avaliador (270 a 330)
    if (soma < 270) return alert("Avaliação muito baixa! Você deve distribuir no mínimo 270 pontos.");
    if (soma > 330) return alert("Avaliação estourou o limite! O máximo é 330 pontos.");

    let avaliacao = {
        ataque: parseInt(document.getElementById(`atr-atq_${dono}`).value),
        defesa: parseInt(document.getElementById(`atr-def_${dono}`).value),
        forca: parseInt(document.getElementById(`atr-for_${dono}`).value),
        velocidade: parseInt(document.getElementById(`atr-vel_${dono}`).value),
        habilidade: parseInt(document.getElementById(`atr-hab_${dono}`).value),
        data: new Date().toISOString()
    };

    db.ref(`ligas/${ligaLogada}/pro_players/${dono}/avaliacoes/${userLogado}`).set(avaliacao).then(() => {
        fecharModalAvaliacao();
        alert("Avaliação registrada com sucesso!");
    });
}

function toggleMenu() {
    const sidebar = document.querySelector('.sidebar');
    const menuAberto = sidebar.classList.toggle('aberta');
    if (menuAberto) document.body.classList.add('menu-aberto');
    else document.body.classList.remove('menu-aberto');
}

document.addEventListener('click', (e) => {
    const sidebar = document.querySelector('.sidebar');
    if (window.innerWidth <= 768 && sidebar && sidebar.classList.contains('aberta')) {
        if (e.target.tagName === 'BUTTON' && !e.target.classList.contains('btn-menu')) {
            sidebar.classList.remove('aberta'); document.body.classList.remove('menu-aberto');
        }
        if (!e.target.closest('.sidebar') && !e.target.closest('.btn-menu')) {
            sidebar.classList.remove('aberta'); document.body.classList.remove('menu-aberto');
        }
    }
});

function deslogar() { localStorage.removeItem('treinadorLiga'); localStorage.removeItem('treinadorUsuario'); window.location.href = "index.html"; }