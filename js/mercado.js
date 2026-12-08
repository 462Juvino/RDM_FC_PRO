// js/mercado.js

const ligaLogada = localStorage.getItem('treinadorLiga');
const userLogado = localStorage.getItem('treinadorUsuario');

// JANELAS 12-13 -> 19-20 e 19-20 -> 12-13
const JANELAS_MERCADO = { manha: { inicio: 12, fim: 13 }, noite: { inicio: 19, fim: 20 } };
function getJanelaAtual(){ const h=new Date().getHours(); if(h>=12&&h<13) return 'manha'; if(h>=19&&h<20) return 'noite'; return 'fechado'; }
function isMercadoAberto(){ return getJanelaAtual()!=='fechado'; }
function getProximaJanelaTexto(){ const h=new Date().getHours(); if(h<12) return `abre às 12:00 (em ${12-h}h)`; if(h<13) return `aberta agora!`; if(h<19) return `abre às 19:00 (em ${19-h}h)`; if(h<20) return `aberta agora!`; return `abre amanhã 12:00`; }

if (!ligaLogada ||!userLogado) window.location.href = "index.html";

let dadosUsuario = {};
let todosJogadores = [];
let meuElenco = []; // Adicione esta linha!
let saldoAtual = 0;
let propostasEnviadasGlobais = [];
let propostasRecebidasGlobais = [];
let timesReaisGlobais = [];
let fundosInvestimentoGlobais = {}; // 🏦 Guarda o dinheiro de quem investiu!

window.addEventListener('DOMContentLoaded', () => {
    db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}`).once('value').then(snapshot => {
        dadosUsuario = snapshot.val();

        if(!dadosUsuario) return window.location.href = "index.html";

        document.getElementById('nome-treinador').innerText = dadosUsuario.nome;
        document.getElementById('nome-time').innerText = dadosUsuario.timeAtual.replace(/_/g, ' ');
        saldoAtual = dadosUsuario.caixaClube || 0;
        document.getElementById('saldo-treinador').innerText = formatarDinheiro(saldoAtual);

        carregarMundo();
    });
});

function carregarMundo() {
    Promise.all([
        db.ref('banco_global_times').once('value'),
        db.ref(`ligas/${ligaLogada}/pro_players`).once('value'),
        db.ref(`ligas/${ligaLogada}/mercado_propostas`).once('value'),
        db.ref(`ligas/${ligaLogada}/usuarios`).once('value'),
        db.ref(`ligas/${ligaLogada}/banco_investidores`).once('value') // 🏦 NOVA BUSCA
    ]).then(([snapBanco, snapPro, snapProp, snapUsers, snapBancoInv]) => {
        const banco = snapBanco.val() || {};
        const pros = snapPro.val() || {};
        const propostas = snapProp.val() || {};
        const usuarios = snapUsers.val() || {};

        fundosInvestimentoGlobais = snapBancoInv.val() || {};
        // Garante que a IA do Banco Central sempre tenha dinheiro infinito para emprestar caso ninguém invista
        if (!fundosInvestimentoGlobais['Banco Central da Liga']) {
            fundosInvestimentoGlobais['Banco Central da Liga'] = { saldo: 500000000, is_ia: true };
        }

        todosJogadores = [];
        meuElenco = [];
        propostasEnviadasGlobais = [];
        propostasRecebidasGlobais = [];

        // Mapeia quem são os players reais (Humanos)
        timesReaisGlobais = Object.values(usuarios).map(u => u.timeAtual).filter(t => t && t !== "Sem Clube");

        // 1. CARREGA O MUNDO REAL (Série A, Série B, Agentes Livres e PRO Players já formatados)
        for (let time in banco) {
            if (time.startsWith("Agentes_Livres") && time !== `Agentes_Livres_${ligaLogada}`) continue;

            let elenco = banco[time].jogadores;
            if (!elenco) continue;

            for (let idJog in elenco) {
                let j = elenco[idJog];
                if(!j ||!j.nome) continue;
                let isPro = j.pro_player || (j.nome && j.nome.includes("(PRO)"));
                let at = j.atributos || {ataque:5, defesa:5, forca:5, velocidade:5, habilidade:5};

                let atq = at.ataque || 0; let def = at.defesa || 0; let frc = at.forca || 0; let vel = at.velocidade || 0; let hab = at.habilidade || 0;

                if (isPro && (atq > 20 || def > 20 || frc > 20)) {
                    atq = Math.round(atq / 6); def = Math.round(def / 6); frc = Math.round(frc / 6); vel = Math.round(vel / 6); hab = Math.round(hab / 6);
                }

                let ovrAvg = Math.round((atq + def + frc + vel + hab) / 5);

                let ehLenda = (j.nome && j.nome.includes("(Lenda)")) || time === "Lendas_Futebol";
                let valorBase = j.valor_mercado || 0;
                let valorFinal = valorBase;
                if(time.startsWith("Agentes_Livres") &&!ehLenda){
                    valorFinal = Math.round(valorBase * 0.5);
                }

                let objJogador = {
                    id_banco: idJog,
                    nome: j.nome,
                    idade: j.idade || 20,
                    clube: time.startsWith("Agentes_Livres") ? "Agentes Livres" : time.replace(/_/g, ' '),
                    posicao: j.posicoes ? j.posicoes.p : "N/A",
                    forca: ovrAvg,
                    atributos: { ataque: atq, defesa: def, forca: frc, velocidade: vel, habilidade: hab },
                    valor: valorFinal,
                    valorOriginal: valorBase,
                    isPro: isPro,
                    ehLenda: ehLenda,
                    timeCru: time
                };

                todosJogadores.push(objJogador);
                if (time === dadosUsuario.timeAtual) meuElenco.push(objJogador);
            }
        }

        // 2. CARREGA A VITRINE (PRO PLAYERS NA BASE)
        for (let dono in pros) {
            let p = pros[dono];
            if (p.status === "avaliando" || !p.status) {
                let at = p.atributos_base;
                let qtdVotos = 1;
                let sA = at.ataque, sD = at.defesa, sF = at.forca, sV = at.velocidade, sH = at.habilidade;

                if (p.avaliacoes) {
                    for (let v in p.avaliacoes) {
                        let av = p.avaliacoes[v];
                        sA += av.ataque || 60; sD += av.defesa || 60; sF += av.forca || 60; sV += av.velocidade || 60; sH += av.habilidade || 60;
                        qtdVotos++;
                    }
                }

                let mxA = Math.round((sA / qtdVotos) / 6); let mxD = Math.round((sD / qtdVotos) / 6); let mxF = Math.round((sF / qtdVotos) / 6); let mxV = Math.round((sV / qtdVotos) / 6); let mxH = Math.round((sH / qtdVotos) / 6);
                let ovrDinâmico = Math.round((mxA + mxD + mxF + mxV + mxH) / 5);

                todosJogadores.push({
                    id_banco: "PRO_" + dono, nome: p.nome + " (PRO)", idade: 17, clube: "Base (Em Avaliação)", posicao: p.posicao,
                    forca: ovrDinâmico, atributos: { ataque: mxA, defesa: mxD, forca: mxF, velocidade: mxV, habilidade: mxH }, valor: 0, isPro: true, avaliando: true,
                    timeCru: "Base"
                });
            }
        }

        // 🟢 FIX SUPREMO DE DUPLICATAS: Usa o NOME do jogador como chave. Nunca existirão 2 iguais na tela!
        let mapaUnico = {};
        for (let j of todosJogadores) {
            if (!j.nome) continue;
            let chaveNome = j.nome.trim().toLowerCase();

            if (!mapaUnico[chaveNome]) {
                mapaUnico[chaveNome] = j;
            } else {
                let atual = mapaUnico[chaveNome];
                let atualLivre = (atual.timeCru || "").startsWith('Agentes_Livres');
                let novoLivre = (j.timeCru || "").startsWith('Agentes_Livres');

                // Se achou um clone, dá prioridade pro jogador que já está contratado num Clube Real
                if (atualLivre && !novoLivre) {
                    mapaUnico[chaveNome] = j;
                }
            }
        }
        todosJogadores = Object.values(mapaUnico);
        todosJogadores.sort((a, b) => b.forca - a.forca);

                // 3. INJETA / ATUALIZA O FILTRO DE CLUBES DINAMICAMENTE (CORRIGIDO)
        let selectClubeExistente = document.getElementById('filtro-clube');
        let clubesUnicos = [...new Set(todosJogadores.map(j => j.timeCru))].sort();

        if (selectClubeExistente) {
            let valorAtual = selectClubeExistente.value;
            selectClubeExistente.innerHTML = `<option value="TODOS_CLUBES">🌍 Todos os Clubes</option>`;
            clubesUnicos.forEach(c => {
                let nomeBonito = c.replace(/_/g, ' ');
                if(c === "Base") nomeBonito = "🌟 Categoria de Base";
                if(c.startsWith("Agentes")) nomeBonito = "💼 Agentes Livres";
                if(c === "Lendas_Futebol") nomeBonito = "⭐ Lendas";
                selectClubeExistente.innerHTML += `<option value="${c}">${nomeBonito}</option>`;
            });
            if([...selectClubeExistente.options].some(o=>o.value===valorAtual)){
                selectClubeExistente.value = valorAtual;
            }
            // Garante que o filtro funciona
            selectClubeExistente.onchange = () => { window.filtroForcadoAgentesLivres = false; renderizarMercado(); };
            let selectPos = document.getElementById('filtro-posicao');
            if(selectPos) selectPos.onchange = () => renderizarMercado();
        }

                // 4. MAPEIA AS TRANSAÇÕES E PROPOSTAS (COM CONTRAPROPOSTA)
        for (let idAlvo in propostas) {
            let lances = propostas[idAlvo];
            let alvoEncontrado = todosJogadores.find(j => j.id_banco === idAlvo);
            let donoAlvo = alvoEncontrado? alvoEncontrado.clube : "Desconhecido";
            let nomeAlvo = alvoEncontrado? alvoEncontrado.nome : "Jogador";

            for (let login in lances) {
                let lance = lances[login];
                let comp = lance.time_comprador;

                let isCompReal = timesReaisGlobais.includes(comp);
                let isVendReal = timesReaisGlobais.includes(donoAlvo.replace(/ /g, '_'));

                let objLance = {
                    id_alvo: idAlvo, nome_alvo: nomeAlvo, comprador: comp, vendedor: donoAlvo,
                    valor: lance.valor_oferecido, id_troca: lance.id_jogador_oferecido,
                    is_comp_real: isCompReal, is_vend_real: isVendReal,
                    data_proposta: lance.data_proposta,
                    login_comprador: login,
                    tipo_negocio: lance.tipo_negocio || 'compra',
                    duracao_rodadas: lance.duracao_rodadas || 0,
                    is_contra: lance.tipo_negocio === 'contraproposta'
                };

                if (comp === dadosUsuario.timeAtual || lance.proposta_original_de === userLogado) {
                    propostasEnviadasGlobais.push(objLance);
                }
                if (donoAlvo === dadosUsuario.timeAtual.replace(/_/g, ' ')) {
                    propostasRecebidasGlobais.push(objLance);
                }
            }
        }

        atualizarBotaoTransacoes();
        renderizarMercado();
    });
}

window.renderizarMercado = function(termoBusca = "") {
    const selectPos = document.getElementById('filtro-posicao');
    if (selectPos && !document.getElementById('opt-pro')) {
        selectPos.innerHTML += `<option id="opt-pro" value="PRO_PLAYERS" style="color:var(--verde-campo); font-weight:bold;">🌟 Apenas Pro Players</option>`;
    }

    const filtroPos = selectPos ? selectPos.value : "TODOS";
    const selectClube = document.getElementById('filtro-clube');
    const filtroClube = selectClube ? selectClube.value : "TODOS";

    const tbody = document.getElementById('tabela-mercado');
    if(!tbody) return;

    tbody.innerHTML = "";

    // Detecta se a tela é de Celular (Mobile) - com scroll lateral
    let isMobile = window.innerWidth <= 768;

    // Libera arrasto pro lado no celular
    let tabela = document.querySelector('table');
    if(tabela){
        tabela.style.display = 'block';
        tabela.style.overflowX = 'auto';
        tabela.style.whiteSpace = 'nowrap';
        tabela.style.webkitOverflowScrolling = 'touch';
    }
    let wrapper = document.getElementById('tabela-mercado')?.parentElement;
    if(wrapper){
        wrapper.style.overflowX = 'auto';
        wrapper.style.display = 'block';
        wrapper.style.webkitOverflowScrolling = 'touch';
    }

    // Mantém cabeçalho completo mas com largura mínima pra poder rolar
    let theadTr = document.querySelector('thead tr');
    if (theadTr) {
        if (isMobile) {
            theadTr.innerHTML = `
                <th style="text-align: left; padding: 12px; min-width:140px;">Atleta</th><th style="min-width:45px;">P</th><th style="min-width:45px;">OVR</th><th style="min-width:80px;">Clube</th><th style="min-width:80px;">Valor</th><th style="min-width:90px;">Ação</th>
            `;
        } else {
            theadTr.innerHTML = `
                <th style="text-align: left; padding: 12px;">Atleta</th><th>Posição</th><th>OVR</th><th>Clube Atual</th><th>Passe (Valor)</th><th>Ação</th>
            `;
        }
    }

    let exibidos = 0;

    for (let i = 0; i < todosJogadores.length; i++) {
        let j = todosJogadores[i];

        // 🟢 Filtro de Posição
        if (filtroPos !== "TODOS") {
            if (filtroPos === "PRO_PLAYERS" && !j.isPro) continue;
            if (filtroPos === "Atacante" && !["Atacante", "Ponta", "Centroavante"].includes(j.posicao)) continue;
            if (filtroPos !== "Atacante" && filtroPos !== "PRO_PLAYERS" && j.posicao !== filtroPos) continue;
        }

                // 🟢 Filtro de Clube (CORRIGIDO - não trava)
        if (termoBusca === "AGENTES_LIVRES") {
            if (!j.timeCru.includes("Agentes_Livres")) continue;
        } else if (window.filtroForcadoAgentesLivres) {
            if (!j.timeCru.includes("Agentes_Livres")) continue;
        } else if (filtroClube!== "TODOS" && filtroClube!== "TODOS_CLUBES" && j.timeCru!== filtroClube) {
            continue;
        }

        if (termoBusca && typeof termoBusca === 'string') {
            if (!j.nome.toLowerCase().includes(termoBusca.toLowerCase())) continue;
        }

        if (exibidos >= 150) break; // Exibe até 150 para garantir que todos do time caibam

        let ehDoMeuTime = (j.clube === dadosUsuario.timeAtual.replace(/_/g, ' '));

        // Ação Dinâmica de Clique na Linha (Mobile & Desktop)
        let acaoClick = "";
        if (j.avaliando) acaoClick = `alert('Na Base. Aguarde a formatação deste Pro Player na 5ª Rodada!')`;
        else if (dadosUsuario.timeAtual === "Sem Clube") acaoClick = `alert('Requer Clube para negociar.')`;
        else if (ehDoMeuTime) acaoClick = `abrirOpcoesMeuJogador('${j.id_banco}')`;
        else acaoClick = `fazerProposta('${j.id_banco}')`;

        // Formatação Enxuta (Celular) vs Completa (PC)
        let posF = isMobile ? j.posicao.charAt(0) : j.posicao;
        let clubeF = isMobile ? j.clube.substring(0, 3).toUpperCase() : j.clube;
        let valorF = formatarDinheiro(j.valor);

        if (isMobile && j.valor > 0) {
            valorF = (j.valor / 1000000).toFixed(1) + "M"; // Transforma 10.000.000 em 10.0M
        } else if (j.valor === 0) {
            valorF = "-";
        }

        let btnDesktop = "";
        if (!isMobile) {
            if (j.avaliando) btnDesktop = `<button disabled style="background:#222; border:1px dashed #555; color:#aaa; padding:4px 8px; border-radius:4px; font-size:11px; cursor:not-allowed;">Na Base</button>`;
            else if (dadosUsuario.timeAtual === "Sem Clube") btnDesktop = `<button disabled style="background:#555; border:none; color:#aaa; padding:4px 8px; border-radius:4px; font-size:11px;">Requer Clube</button>`;
            else if (ehDoMeuTime) btnDesktop = `<button onclick="abrirOpcoesMeuJogador('${j.id_banco}')" style="background:#555; border:none; padding:4px 8px; border-radius:4px; font-size:11px; cursor:pointer;">Seu Atleta</button>`;
            else btnDesktop = `<button onclick="fazerProposta('${j.id_banco}')" style="background:#ff8c00; border:none; color:#fff; padding:4px 10px; border-radius:4px; cursor:pointer; font-size:11px;">Negociar</button>`;
        }

        tbody.innerHTML += `
            <tr onclick="${acaoClick}" style="border-bottom: 1px solid #333; cursor: pointer; transition: 0.2s;" onmouseover="this.style.background='#222'" onmouseout="this.style.background='transparent'">
                <td style="text-align: left; padding: 12px; font-weight: bold; color: ${j.isPro ? 'var(--verde-campo)' : '#fff'};">
                    ${j.isPro ? '🌟 ' : ''}${j.nome}
                </td>
                <td style="font-size: 13px;">${posF}</td>
                <td style="color: #ff8c00; font-weight: bold;">${j.forca}</td>
                <td style="font-size: 13px; color: ${j.avaliando ? '#888' : '#aaa'};">${clubeF}</td>
                <td style="color: #ddd; font-size: 13px;">${valorF}</td>
                ${!isMobile ? `<td>${btnDesktop}</td>` : ''}
            </tr>
        `;
        exibidos++;
    }
}

function pesquisarJogador() {
    const termo = document.getElementById('busca-jogador').value;
    renderizarMercado(termo);
}

let propostaPendente = { idJogador: null, nome: "", valorBase: 0, clubeDono: "", tipoAtual: "compra", rodadas: 5 };

function fazerProposta(idJogador) {
    if(!isMercadoAberto()){
        const modal=document.getElementById('modal-proposta-dinamico')||document.createElement('div');
        modal.id='modal-proposta-dinamico';
        modal.style.cssText="position:fixed; inset:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10000; display:flex; justify-content:center; align-items:flex-start; padding:15px; box-sizing:border-box; overflow-y:auto;";
        document.body.appendChild(modal);
        modal.innerHTML=`<div style="background:#1a1a1a;width:100%;max-width:400px;border-radius:12px;border:2px solid #ff8c00;padding:25px;text-align:center; margin:auto; box-sizing:border-box; max-height:calc(100vh - 30px); overflow-y:auto;"><div style="font-size:40px;">🔒</div><h2 style="color:#ff8c00;">Mercado Fechado</h2><p style="color:#ccc;">Abre só 12:00-13:00 e 19:00-20:00</p><p style="color:#aaa;font-size:13px;">${getProximaJanelaTexto()}<br><br>12-13 → resposta 19-20<br>19-20 → resposta 12-13 do dia seguinte</p><button onclick="document.getElementById('modal-proposta-dinamico').style.display='none'" style="width:100%;padding:10px;background:#333;color:#fff;border:1px solid #555;border-radius:6px;margin-top:15px;cursor:pointer;">Fechar</button></div>`;
        modal.style.display='flex'; return;
    }
    let j = todosJogadores.find(x => x.id_banco === idJogador);
    if (!j) return;

    propostaPendente = { idJogador: j.id_banco, nome: j.nome, valorBase: j.valor, clubeDono: j.clube, tipoAtual: "compra", rodadas: 5 };

    // Criamos um modal novinho em folha dinamicamente para suportar o sistema de Abas
    let modal = document.getElementById('modal-proposta-dinamico');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-proposta-dinamico';
        modal.style.cssText = "position:fixed; inset:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10000; display:flex; justify-content:center; align-items:flex-start; padding:15px; box-sizing:border-box; overflow-y:auto;";
        document.body.appendChild(modal);
    }

    let optionsTroca = '<option value="">Nenhum - Apenas Dinheiro</option>';
    meuElenco.sort((a,b) => b.valor - a.valor).forEach(meuJ => {
        optionsTroca += `<option value="${meuJ.id_banco}">${meuJ.nome} (OVR: ${meuJ.forca})</option>`;
    });

    // Layout Moderno com Abas de Negociação - CORRIGIDO ID + ESTOURO
    modal.innerHTML = `
        <div style="background:#1a1a1a; width:100%; max-width:450px; border-radius:8px; border:1px solid #444; overflow:hidden; max-height:calc(100vh - 30px); display:flex; flex-direction:column; margin:auto; box-sizing:border-box;">
            <div style="padding:15px; border-bottom:1px solid #333; display:flex; justify-content:space-between; align-items:center; background:#111; flex-shrink:0;">
                <h2 style="color:#ff8c00; margin:0; font-size:16px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:80%;">Negociar: ${j.nome}</h2>
                <button onclick="fecharModalProposta()" style="background:transparent; border:none; color:#aaa; font-size:22px; cursor:pointer; flex-shrink:0;">&times;</button>
            </div>

            <div style="display:flex; border-bottom:1px solid #333; flex-shrink:0;">
                <button id="aba-compra" onclick="mudarAbaProposta('compra')" style="flex:1; padding:12px; background:#2a2a2a; color:#fff; border:none; cursor:pointer; font-weight:bold; border-right:1px solid #333;">💰 Compra</button>
                <button id="aba-emp" onclick="mudarAbaProposta('emprestimo')" style="flex:1; padding:12px; background:#111; color:#888; border:none; cursor:pointer; font-weight:bold;">🤝 Empréstimo</button>
            </div>

            <div id="conteudo-proposta" style="padding:15px; overflow-y:auto; flex:1; box-sizing:border-box;">
                <!-- conteúdo injetado aqui -->
            </div>
        </div>
    `;

    modal.style.display = 'flex';
    window.optionsTrocaGlobais = optionsTroca; // Guarda para usar na aba
    window.mudarAbaProposta('compra'); // Abre direto na aba de compra padrão
}

window.mudarAbaProposta = function(tipo) {
    propostaPendente.tipoAtual = tipo;
    document.getElementById('aba-compra').style.background = tipo === 'compra' ? '#2a2a2a' : '#111';
    document.getElementById('aba-compra').style.color = tipo === 'compra' ? '#fff' : '#888';
    document.getElementById('aba-emp').style.background = tipo === 'emprestimo' ? '#2a2a2a' : '#111';
    document.getElementById('aba-emp').style.color = tipo === 'emprestimo' ? '#fff' : '#888';

    const div = document.getElementById('conteudo-proposta');

    if (tipo === 'compra') {
        div.innerHTML = `
            <p style="color:#ccc; font-size:13px; margin-top:0;">Adquira o passe definitivo do jogador para o seu clube.</p>
            <div style="margin-bottom:15px;">
                <label style="color:#888; font-size:12px;">Valor Oferecido (Passe base: ${formatarDinheiro(propostaPendente.valorBase)})</label>
                <input type="number" id="input-valor-proposta" value="${propostaPendente.valorBase}" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
            </div>
            <div style="margin-bottom:15px;">
                <label style="color:#888; font-size:12px;">Incluir jogador na troca (Opcional)</label>
                <select id="select-jogador-troca" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
                    ${window.optionsTrocaGlobais}
                </select>
            </div>
            <div style="text-align:right; font-size:12px; color:#aaa; margin-bottom:15px;">Seu Caixa: <strong id="prop-seu-caixa" style="color:var(--verde-campo);">${formatarDinheiro(saldoAtual)}</strong></div>
            <button onclick="confirmarProposta()" style="width:100%; padding:12px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:14px;">Enviar Proposta de Compra</button>
        `;
    } else {
        // Cálculo Mágico da Diretoria: A IA sugere cobrar 2% do passe por cada rodada emprestada
        let valorEmprestimoSugerido = Math.round(propostaPendente.valorBase * 0.02 * propostaPendente.rodadas);
        if(valorEmprestimoSugerido === 0) valorEmprestimoSugerido = 100000; // Taxa mínima

        div.innerHTML = `
            <p style="color:#ccc; font-size:13px; margin-top:0;">Alugue o jogador temporariamente. (Sem opções de troca)</p>
            <div style="margin-bottom:15px;">
                <label style="color:#888; font-size:12px;">Prazo do Empréstimo (Rodadas)</label>
                <select id="select-rodadas-emp" onchange="atualizarValorEmprestimo()" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
                    <option value="5">Curto (5 Rodadas)</option>
                    <option value="10">Médio (10 Rodadas)</option>
                    <option value="19">Meio Turno (19 Rodadas)</option>
                    <option value="38">Temporada Cheia (38 Rodadas)</option>
                </select>
            </div>
            <div style="margin-bottom:15px;">
                <label style="color:#888; font-size:12px;">Taxa do Empréstimo (Paga à vista)</label>
                <input type="number" id="input-valor-proposta" value="${valorEmprestimoSugerido}" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
                <small style="color:#666;">Sugestão da liga: ~2% do passe por rodada.</small>
            </div>
            <div style="text-align:right; font-size:12px; color:#aaa; margin-bottom:15px;">Seu Caixa: <strong id="prop-seu-caixa" style="color:var(--verde-campo);">${formatarDinheiro(saldoAtual)}</strong></div>
            <button onclick="confirmarProposta()" style="width:100%; padding:12px; background:var(--verde-campo); color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:14px;">Enviar Oferta de Empréstimo</button>
        `;
        document.getElementById('select-rodadas-emp').value = propostaPendente.rodadas;
    }
};

window.atualizarValorEmprestimo = function() {
    let rodadas = parseInt(document.getElementById('select-rodadas-emp').value);
    propostaPendente.rodadas = rodadas;
    let valorEmprestimoSugerido = Math.round(propostaPendente.valorBase * 0.02 * rodadas);
    if(valorEmprestimoSugerido === 0) valorEmprestimoSugerido = 100000;
    document.getElementById('input-valor-proposta').value = valorEmprestimoSugerido;
};

function fecharModalProposta() {
    const modalDin = document.getElementById('modal-proposta-dinamico');
    if (modalDin) modalDin.style.display = 'none';

    // Oculta o modal antigo caso ele ainda esteja perdido no HTML do usuário
    const modalAntigo = document.getElementById('modal-proposta');
    if (modalAntigo) modalAntigo.style.display = 'none';

    propostaPendente = { idJogador: null, nome: "", valorBase: 0, clubeDono: "", tipoAtual: "compra", rodadas: 5 };
}

function confirmarProposta() {
    let valorSugerido = parseInt(document.getElementById('input-valor-proposta').value);
    let selectTroca = document.getElementById('select-jogador-troca');
    let idJogadorTroca = selectTroca ? selectTroca.value : "";
    let tipo = propostaPendente.tipoAtual;
    let rodadas = tipo === 'emprestimo' ? parseInt(document.getElementById('select-rodadas-emp').value) : 0;

    if (isNaN(valorSugerido)) valorSugerido = 0;

    // 🟢 IMPEDE USUÁRIOS SEM CLUBE DE ENVIAR PROPOSTAS
    if (!dadosUsuario.timeAtual || dadosUsuario.timeAtual === "Sem Clube") {
        alert("Acesso Negado: Apenas dirigentes de Clubes ativos ou a IA podem fazer propostas no mercado.");
        return;
    }

    document.getElementById('input-valor-proposta').style.borderColor = '#555';
    document.getElementById('prop-seu-caixa').style.color = 'var(--verde-campo)';

    // Validação
    if (valorSugerido <= 0 && (!idJogadorTroca || tipo === 'emprestimo')) {
        document.getElementById('input-valor-proposta').style.borderColor = '#dc3545';
        return;
    }
    if (valorSugerido > saldoAtual) {
        document.getElementById('input-valor-proposta').style.borderColor = '#dc3545';
        document.getElementById('prop-seu-caixa').style.color = '#dc3545';
        return;
    }

    let propostaObj = {
        time_comprador: dadosUsuario.timeAtual,
        valor_oferecido: valorSugerido,
        data_proposta: new Date().toISOString(),
        tipo_negocio: tipo // Agora o banco de dados sabe se é compra ou empréstimo!
    };

    if (tipo === 'compra' && idJogadorTroca) {
        propostaObj.id_jogador_oferecido = idJogadorTroca;
    } else if (tipo === 'emprestimo') {
        propostaObj.duracao_rodadas = rodadas;
    }

    db.ref(`ligas/${ligaLogada}/mercado_propostas/${propostaPendente.idJogador}/${userLogado}`).set(propostaObj).then(() => {
        let textoSucesso = tipo === 'compra'
            ? "A diretoria analisará os valores oferecidos para a compra em definitivo."
            : `A diretoria analisará a taxa proposta para o empréstimo de ${rodadas} rodadas.`;

        let modal = document.getElementById('modal-proposta-dinamico');
        modal.innerHTML = `
            <div style="background: var(--card-bg); width: 100%; max-width: 400px; border-radius: 12px; border: 1px solid #00b853; text-align: center; padding: 30px; background: #1a1a1a;">
                <h2 style="color: #00b853; margin-top: 0;">📄 Oferta Enviada!</h2>
                <p style="color: #ccc;">${textoSucesso}</p>
                <button onclick="window.location.reload()" style="background: #333; color: white; border: 1px solid #555; padding: 8px 20px; border-radius: 6px; margin-top: 15px; cursor: pointer;">Fechar</button>
            </div>
        `;
    }).catch(erro => console.error("Erro ao enviar proposta:", erro));
}
window.pagarParcelaDivida = async function(idDivida){
  const snapDiv = await db.ref(`ligas/${ligaLogada}/dividas_financeiras/${idDivida}`).once('value');
  const div = snapDiv.val();
  if(!div) return alert('Dívida não existe');
  if(div.devedor!==dadosUsuario.timeAtual) return alert('Não é sua');
  if(saldoAtual < div.parcela_rodada) return alert(`Saldo insuficiente. Parcela ${formatarDinheiro(div.parcela_rodada)} e você tem ${formatarDinheiro(saldoAtual)}`);
  if(!confirm(`Pagar 1 parcela de ${formatarDinheiro(div.parcela_rodada)} para ${div.credor.replace(/_/g,' ')}? Restam ${div.rodadas_restantes}`)) return;
  let novoTotal = div.valor_total - div.parcela_rodada;
  let novasRodadas = div.rodadas_restantes -1;
  let updates={};
  updates[`ligas/${ligaLogada}/usuarios/${userLogado}/caixaClube`] = saldoAtual - div.parcela_rodada;
  // devolve pro credor
  const snapUsers = await db.ref(`ligas/${ligaLogada}/usuarios`).once('value');
  const users = snapUsers.val()||{};
  let loginCredor = Object.keys(users).find(u=> users[u].timeAtual===div.credor);
  if(loginCredor){
    updates[`ligas/${ligaLogada}/usuarios/${loginCredor}/caixaClube`] = (users[loginCredor].caixaClube||0) + div.parcela_rodada;
  } else if(fundosInvestimentoGlobais[div.credor]){
    updates[`ligas/${ligaLogada}/banco_investidores/${div.credor}/saldo`] = (fundosInvestimentoGlobais[div.credor].saldo||0) + div.parcela_rodada;
  }
  if(novoTotal<=0 || novasRodadas<=0){
    updates[`ligas/${ligaLogada}/dividas_financeiras/${idDivida}`]=null;
  } else {
    updates[`ligas/${ligaLogada}/dividas_financeiras/${idDivida}/valor_total`]=novoTotal;
    updates[`ligas/${ligaLogada}/dividas_financeiras/${idDivida}/rodadas_restantes`]=novasRodadas;
  }
  await db.ref().update(updates);
  alert('✅ Parcela paga!');
  carregarMundo();
};

window.pagarDividaCompleta = async function(idDivida){
  const snapDiv = await db.ref(`ligas/${ligaLogada}/dividas_financeiras/${idDivida}`).once('value');
  const div = snapDiv.val();
  if(!div) return alert('Dívida não existe');
  if(saldoAtual < div.valor_total) return alert(`Saldo insuficiente. Precisa ${formatarDinheiro(div.valor_total)}`);
  if(!confirm(`Pagar TUDO ${formatarDinheiro(div.valor_total)} para ${div.credor.replace(/_/g,' ')}?`)) return;
  let updates={};
  updates[`ligas/${ligaLogada}/usuarios/${userLogado}/caixaClube`] = saldoAtual - div.valor_total;
  updates[`ligas/${ligaLogada}/dividas_financeiras/${idDivida}`]=null;
  const snapUsers = await db.ref(`ligas/${ligaLogada}/usuarios`).once('value');
  const users = snapUsers.val()||{};
  let loginCredor = Object.keys(users).find(u=> users[u].timeAtual===div.credor);
  if(loginCredor){
    updates[`ligas/${ligaLogada}/usuarios/${loginCredor}/caixaClube`] = (users[loginCredor].caixaClube||0) + div.valor_total;
  } else if(fundosInvestimentoGlobais[div.credor]){
    updates[`ligas/${ligaLogada}/banco_investidores/${div.credor}/saldo`] = (fundosInvestimentoGlobais[div.credor].saldo||0) + div.valor_total;
  }
  await db.ref().update(updates);
  alert('✅ Dívida quitada!');
  carregarMundo();
};

function formatarDinheiro(valor) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(valor);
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

// ========================================================
// CENTRAL DE TRANSAÇÕES (VISUAL)
// ========================================================
function atualizarBotaoTransacoes() {
    if (dadosUsuario.timeAtual === "Sem Clube") return;

    let floatBtn = document.getElementById('btn-float-transacoes');
    if (floatBtn) floatBtn.remove();

    let btn = document.getElementById('btn-transacoes-inline');
    if (!btn) {
        btn = document.createElement('button');
        btn.id = 'btn-transacoes-inline';
        btn.onclick = abrirModalTransacoes;
        btn.style.cssText = "background: #2a2a2a; color: #ccc; border: 1px solid #444; border-radius: 6px; padding: 4px 12px; font-size: 13px; font-weight: normal; cursor: pointer; margin-left: 15px; transition: 0.2s; display: inline-flex; align-items: center; gap: 6px;";
        btn.onmouseover = () => { btn.style.background = "#333"; btn.style.color = "#fff"; };
        btn.onmouseout = () => { btn.style.background = "#2a2a2a"; btn.style.color = "#ccc"; };

        // Radar Inteligente: Procura especificamente o texto "Mercado da Bola"
        let titulos = document.querySelectorAll('h1, h2, h3, h4, h5');
        let tituloCorreto = null;

        for (let t of titulos) {
            if (t.textContent.includes("Mercado da Bola")) {
                tituloCorreto = t;
                break;
            }
        }

        if (tituloCorreto) {
            // Usa Flexbox para alinhar perfeitamente o título e o botão lado a lado
            tituloCorreto.style.display = "flex";
            tituloCorreto.style.alignItems = "center";
            tituloCorreto.appendChild(btn);
        } else {
            document.body.appendChild(btn);
        }
    }

    let total = propostasEnviadasGlobais.length + propostasRecebidasGlobais.length;
    let corBadge = total > 0 ? "var(--verde-campo)" : "#555";
    let corTexto = total > 0 ? "#fff" : "#aaa";

    btn.innerHTML = `💼 Transações <span style="background:${corBadge}; color:${corTexto}; padding:2px 6px; border-radius:10px; font-size:11px; font-weight:bold;">${total}</span>`;
}



function abrirModalTransacoes() {
    let modal = document.getElementById('modal-transacoes-ativas');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'modal-transacoes-ativas';
        modal.style.cssText = "position:fixed; inset:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10000; display:flex; justify-content:center; align-items:flex-start; padding:15px; box-sizing:border-box; overflow-y:auto;";
        document.body.appendChild(modal);
    }

    modal.innerHTML = `
        <div style="background:#1a1a1a; width:100%; max-width:550px; border-radius:8px; border:1px solid #444; display:flex; flex-direction:column; max-height:calc(100vh - 30px); margin:auto; box-sizing:border-box;">
            <div style="padding:15px; border-bottom:1px solid #333; display:flex; justify-content:space-between; align-items:center; flex-shrink:0;">
                <h2 style="color:#ff8c00; margin:0; font-size:18px;">💼 Central de Negociações</h2>
                <button onclick="document.getElementById('modal-transacoes-ativas').style.display='none'" style="background:transparent; border:none; color:#aaa; font-size:22px; cursor:pointer;">&times;</button>
            </div>
            <div style="display:flex; border-bottom:1px solid #333; overflow-x:auto; white-space:nowrap; flex-shrink:0;">
                <button id="tab-env" onclick="renderListaTransacoes('env')" style="flex:1; padding:12px; background:#2a2a2a; color:#fff; border:none; cursor:pointer; font-weight:bold; border-right:1px solid #333; min-width:100px;">📤 Enviadas</button>
                <button id="tab-rec" onclick="renderListaTransacoes('rec')" style="flex:1; padding:12px; background:#111; color:#888; border:none; cursor:pointer; font-weight:bold; border-right:1px solid #333; min-width:100px;">📥 Recebidas</button>
                <button id="tab-banco" onclick="renderListaTransacoes('banco')" style="flex:1; padding:12px; background:#111; color:#888; border:none; cursor:pointer; font-weight:bold; min-width:100px;">🏦 Cofre</button>
            </div>
            <div id="lista-transacoes-conteudo" style="padding:15px; overflow-y:auto; flex:1; min-height:100px; max-height:60vh; box-sizing:border-box;">
            </div>
        </div>
    `;
    modal.style.display = 'flex';
    window.renderListaTransacoes('env'); // Começa na aba de Enviadas
}

window.renderListaTransacoes = function(aba) {
    // Controle visual das abas
    document.getElementById('tab-env').style.background = aba === 'env' ? '#2a2a2a' : '#111';
    document.getElementById('tab-env').style.color = aba === 'env' ? '#fff' : '#888';
    document.getElementById('tab-rec').style.background = aba === 'rec' ? '#2a2a2a' : '#111';
    document.getElementById('tab-rec').style.color = aba === 'rec' ? '#fff' : '#888';
    document.getElementById('tab-banco').style.background = aba === 'banco' ? '#2a2a2a' : '#111';
    document.getElementById('tab-banco').style.color = aba === 'banco' ? '#fff' : '#888';

    const div = document.getElementById('lista-transacoes-conteudo');
    let html = "";

    if (aba === 'banco') {
        let meuTime = dadosUsuario.timeAtual;
        let meuSaldoCofre = fundosInvestimentoGlobais[meuTime]? fundosInvestimentoGlobais[meuTime].saldo : 0;

        let htmlBanco = `
            <div id="area-dividas" style="background:#1a0a0a; border:1px solid #dc3545; padding:15px; border-radius:6px; margin-bottom:15px;">
                <h3 style="color:#dc3545; margin-top:0; font-size:16px;">📉 Minhas Dívidas</h3>
                <div id="lista-dividas-ativas">Carregando...</div>
            </div>


            <div style="background:#111; border:1px solid #333; padding:15px; border-radius:6px; margin-bottom:15px;">
                <h3 style="color:#00b853; margin-top:0; font-size:16px;">💰 Meu Cofre (Fundo do Clube)</h3>
                <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:15px;">
                    <span style="color:#ccc; font-size:14px;">Guardado:</span>
                    <strong style="color:#fff; font-size:18px;">${formatarDinheiro(meuSaldoCofre)}</strong>
                </div>
                <div style="display:flex; gap:10px;">
                    <button onclick="abrirModalCaixaEletronico('depositar', ${meuSaldoCofre})" style="flex:1; padding:8px; background:var(--verde-campo); color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">📥 Depositar</button>
                    <button onclick="abrirModalCaixaEletronico('sacar', ${meuSaldoCofre})" style="flex:1; padding:8px; background:#444; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">📤 Sacar</button>
                </div>
            </div>

            <h3 style="color:#ff8c00; font-size:14px; margin-bottom:10px; border-bottom:1px solid #333; padding-bottom:5px;">🤝 Bancos para Pegar Emprestado</h3>
            <p style="color:#666; font-size:11px;">Clubes com dinheiro no cofre.</p>
        `;

        // DÍVIDAS - 1 PARCELA + TOTAL - ÚNICO LOADER
        db.ref(`ligas/${ligaLogada}/dividas_financeiras`).once('value').then(snapDiv=>{
          const dividas = snapDiv.val()||{};
          let htmlDiv='';
          let tem=false;
          for(let id in dividas){
            let d=dividas[id];
            if(d.devedor!==meuTime) continue;
            tem=true;
            htmlDiv+=`<div style="background:#111; border:1px solid #dc3545; padding:10px; border-radius:6px; margin-bottom:8px;">
              <div style="color:#ccc; font-size:12px;">💸 Para <strong style="color:#fff;">${d.credor.replace(/_/g,' ')}</strong><br>Total: ${formatarDinheiro(d.valor_total)} | Parcela: ${formatarDinheiro(d.parcela_rodada)} | Restam: <strong style="color:#ff8c00;">${d.rodadas_restantes} rod</strong></div>
              <div style="display:flex; gap:6px; margin-top:8px;">
                <button onclick="pagarParcelaDivida('${id}')" style="flex:1; padding:6px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:11px;">Pagar 1 Parcela</button>
                <button onclick="pagarDividaCompleta('${id}')" style="flex:1; padding:6px; background:#00b853; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:11px;">Quitar Tudo</button>
              </div>
            </div>`;
          }
          if(!tem) htmlDiv='<p style="color:#666; font-size:11px;">Nenhuma dívida.</p>';
          const el = document.getElementById('lista-dividas-ativas');
          if(el) el.innerHTML=htmlDiv;
        });

        // Varre todos que investiram dinheiro (menos o seu próprio time)
        for (let clube in fundosInvestimentoGlobais) {
            if (clube === meuTime) continue;

            let investidor = fundosInvestimentoGlobais[clube];
            let badgeIA = investidor.is_ia ? `<span style="font-size:10px; color:#aaa;">(Máquina)</span>` : `<span style="font-size:10px; color:#00b853;">(Player)</span>`;

            htmlBanco += `
            <div style="background:#1a1a1a; border:1px solid #333; padding:10px; border-radius:6px; display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <div>
                    <strong style="color:#fff; font-size:14px;">${clube.replace(/_/g, ' ')} ${badgeIA}</strong><br>
                    <span style="color:#00b853; font-size:12px;">Disponível: ${formatarDinheiro(investidor.saldo)}</span>
                </div>
                <button onclick="abrirModalEmprestimoFinanceiro('${clube}', ${investidor.saldo}, ${investidor.is_ia})" style="padding:6px 12px; background:#dc3545; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:11px;">Pedir Empréstimo</button>
            </div>`;
        }



        div.innerHTML = htmlBanco;

        // Carrega dívidas primeiro
        db.ref(`ligas/${ligaLogada}/dividas_financeiras`).once('value').then(snapDiv=>{
          const dividas = snapDiv.val()||{};
          let htmlDiv='';
          let tem=false;
          for(let id in dividas){
            let d=dividas[id];
            if(d.devedor!==meuTime) continue;
            tem=true;
            htmlDiv+=`<div style="background:#111; border:1px solid #dc3545; padding:10px; border-radius:6px; margin-bottom:8px;">
              <div style="font-size:12px; color:#ccc;">💸 Para <strong style="color:#fff;">${d.credor.replace(/_/g,' ')}</strong><br>
              Total: ${formatarDinheiro(d.valor_total)} | Parcela: ${formatarDinheiro(d.parcela_rodada)} | Restam: <strong style="color:#ff8c00;">${d.rodadas_restantes}</strong></div>
              <div style="display:flex; gap:6px; margin-top:8px;">
                <button onclick="pagarParcelaDivida('${id}')" style="flex:1; padding:6px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:11px;">Pagar 1 Parcela</button>
                <button onclick="pagarDividaCompleta('${id}')" style="flex:1; padding:6px; background:#00b853; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer; font-size:11px;">Pagar Tudo</button>
              </div>
            </div>`;
          }
          if(!tem) htmlDiv='<p style="color:#666; font-size:11px;">Nenhuma dívida. Você está limpo.</p>';
          let el = document.getElementById('lista-dividas-ativas');
          if(el) el.innerHTML=htmlDiv;
        });

        return;
    }

    // ==========================================
    // LÓGICA ANTIGA (OFERTAS ENVIADAS E RECEBIDAS)
    // ==========================================
    let lista = aba === 'env' ? propostasEnviadasGlobais : propostasRecebidasGlobais;

    if (lista.length === 0) {
        div.innerHTML = `<p style="text-align:center; color:#666; margin-top:50px;">Nenhuma transação ${aba==='env'?'enviada':'recebida'} no momento.</p>`;
        return;
    }

    lista.forEach(t => {
        let isRec = aba === 'rec';
        let infoOponente = isRec
            ? `<span style="color:#aaa;">Proposta de:</span> ${t.comprador.replace(/_/g, ' ')} <span style="font-size:10px;">${t.is_comp_real ? '👤 (Player)' : '🤖 (Máquina)'}</span>`
            : `<span style="color:#aaa;">Proposta para:</span> ${t.vendedor} <span style="font-size:10px;">${t.is_vend_real ? '👤 (Player)' : '🤖 (Máquina)'}</span>`;

        // 🟢 Busca a identidade do jogador oferecido na troca e o seu valor!
        let txtTroca = "";
        if (t.id_troca) {
            let jogTroca = todosJogadores.find(jx => jx.id_banco === t.id_troca);
            let nomeTroca = jogTroca ? jogTroca.nome : "Atleta Excluído";
            let valorTroca = jogTroca ? formatarDinheiro(jogTroca.valor) : "";
            txtTroca = `
                <div style="background: rgba(0, 184, 83, 0.1); padding: 4px 8px; border-radius: 4px; border-left: 2px solid var(--verde-campo); color:var(--verde-campo); font-size:12px; margin-top:6px; margin-bottom:6px;">
                    🔄 Ofertou em troca: <strong style="color:#fff;">${nomeTroca}</strong> <span style="color:#888; font-size:11px;">(${valorTroca})</span>
                </div>`;
        }

        let dataFormatada = "Hoje";
        if (t.data_proposta) {
            let d = new Date(t.data_proposta);
            dataFormatada = d.toLocaleDateString('pt-BR') + " às " + d.toLocaleTimeString('pt-BR', {hour: '2-digit', minute:'2-digit'});
        }

        let badgeTipo = t.tipo_negocio === 'emprestimo'
            ? `<span style="background:#0056b3; color:#fff; padding:2px 6px; border-radius:4px; font-size:10px;">🤝 Aluguel (${t.duracao_rodadas} Rodadas)</span>`
            : `<span style="background:var(--verde-campo); color:#fff; padding:2px 6px; border-radius:4px; font-size:10px;">💰 Compra Definitiva</span>`;

        let txtInfo = `
            <div style="margin-top:6px; margin-bottom: 6px;">${badgeTipo}</div>
            <div style="color:#888; font-size:11px; border-top: 1px dashed #333; padding-top: 6px;">
                📅 Enviada em: ${dataFormatada}<br>⏳ Expira hoje, no fechamento do mercado (20h).
            </div>`;

        let acao = "";
        let nomeEscapado = t.nome_alvo.replace(/'/g, "\\'");

        if (!isRec) {
            acao = `<button onclick="cancelarPropostaAtiva('${t.id_alvo}')" style="margin-top:10px; width:100%; padding:8px; background:rgba(220,53,69,0.1); color:#dc3545; border:1px solid #dc3545; border-radius:4px; cursor:pointer; font-weight:bold; transition:0.2s;" onmouseover="this.style.background='#dc3545'; this.style.color='#fff';" onmouseout="this.style.background='rgba(220,53,69,0.1)'; this.style.color='#dc3545';">Retirar Oferta</button>`;
        } else {
            // Se for Agentes Livres mostra botão de Contra-proposta 50%/80%
            let btnContra = '';
            if(t.vendedor && t.vendedor.includes('Agentes Livres')){
              btnContra = `<button onclick="abrirContraProposta('${t.id_alvo}', '${t.login_comprador}')" style="flex:1; padding:8px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">↩️ Contra</button>`;
            }
            acao = `
                <div style="display:flex; gap:8px; margin-top:10px;">
                    <button onclick="aceitarProposta('${t.id_alvo}', '${t.login_comprador}', '${nomeEscapado}')" style="flex:1; padding:8px; background:var(--verde-campo); color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">✅ Aceitar</button>
                    ${btnContra}
                    <button onclick="recusarProposta('${t.id_alvo}', '${t.login_comprador}', '${nomeEscapado}')" style="flex:1; padding:8px; background:rgba(220,53,69,0.1); color:#dc3545; border:1px solid #dc3545; border-radius:4px; font-weight:bold; cursor:pointer;">❌ Recusar</button>
                </div>
            `;
        }

        html += `
            <div style="background:#111; border:1px solid #333; padding:12px; border-radius:6px; margin-bottom:12px;">
                <div style="display:flex; justify-content:space-between; align-items:center; border-bottom:1px solid #222; padding-bottom:6px; margin-bottom:6px;">
                    <strong style="color:#ff8c00; font-size:16px;">${t.nome_alvo}</strong>
                    <strong style="color:#fff;">${formatarDinheiro(t.valor)}</strong>
                </div>
                <div style="font-size:13px; color:#ddd;">
                    ${infoOponente}
                    ${txtTroca}
                    ${txtInfo}
                </div>
                ${acao}
            </div>
        `;
    });
    div.innerHTML = html;
};

window.cancelarPropostaAtiva = function(idAlvo) {
    if(confirm("Deseja realmente retirar esta oferta da mesa?")) {
        db.ref(`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${userLogado}`).remove().then(() => {
            alert("Proposta cancelada e verba liberada!");
            document.getElementById('modal-transacoes-ativas').style.display = 'none';
            carregarMundo();
        });
    }
};

window.recusarProposta = function(idAlvo, loginComprador, nomeAlvo) {
    if(confirm("Deseja realmente RECUSAR e apagar esta oferta?")) {
        let idMsg = "msg_" + Date.now();
        let updates = {};
        updates[`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${loginComprador}`] = null;
        // ✉️ Envia a notificação de recusa
        updates[`ligas/${ligaLogada}/caixa_mensagens/${loginComprador}/${idMsg}`] = {
            tipo: 'recusa',
            texto: `A sua oferta por ${nomeAlvo} foi RECUSADA pelo clube dono.`,
            data: new Date().toISOString()
        };

        db.ref().update(updates).then(() => {
            alert("A oferta foi recusada com sucesso.");
            document.getElementById('modal-transacoes-ativas').style.display = 'none';
            carregarMundo();
        });
    }
};

// Aceitar proposta (definição única): junta a checagem de saldo e os ramos
// de empréstimo/troca da antiga #1 com a busca no banco inteiro da antiga #2.
// O 3º argumento pode ser o nome (botão Aceitar) ou um número (contraproposta).
window.aceitarProposta = async function(idAlvo, loginComprador, terceiroArg) {
    try {
        const snapProp = await db.ref(`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${loginComprador}`).once('value');
        const lance = snapProp.val();
        if(!lance) return alert("Esta proposta já não existe mais.");

        // 3º arg número = valor custom da contraproposta; string (nome) = usa o lance.
        let valorFinal = (typeof terceiroArg === 'number') ? terceiroArg : lance.valor_oferecido;

        const snapBanco = await db.ref('banco_global_times').once('value');
        const banco = snapBanco.val() || {};
        const snapUsers = await db.ref(`ligas/${ligaLogada}/usuarios`).once('value');
        const usuarios = snapUsers.val() || {};

        // Busca o jogador no banco inteiro (ele pode estar nos Agentes Livres).
        let timeDoAlvo = null; let dadosDoAlvo = null;
        for(let t in banco){
            if(banco[t].jogadores && banco[t].jogadores[idAlvo]){ timeDoAlvo = t; dadosDoAlvo = banco[t].jogadores[idAlvo]; break; }
        }
        if(!dadosDoAlvo) return alert("Jogador não encontrado!");

        // Trava de revenda: quem comprou dos livres fica 3 rodadas sem vender.
        const snapCal = await db.ref(`ligas/${ligaLogada}/calendario`).once('value');
        const rodadaAtual = (snapCal.val()||{}).rodadaAtual || 1;
        if(dadosDoAlvo.travado_mercado_ate && dadosDoAlvo.travado_mercado_ate > rodadaAtual){
            return alert(`Travado! ${dadosDoAlvo.nome} só pode ser vendido de novo a partir da rodada ${dadosDoAlvo.travado_mercado_ate}.`);
        }

        let comprador = usuarios[loginComprador];
        if(!comprador || (comprador.caixaClube||0) < valorFinal) {
            return alert("O clube comprador não tem saldo suficiente para honrar esta proposta!");
        }

        let timeComprador = lance.time_comprador;
        let dadosTroca = lance.id_jogador_oferecido ? banco[timeComprador]?.jogadores?.[lance.id_jogador_oferecido] : null;
        let ehLivres = timeDoAlvo && timeDoAlvo.startsWith('Agentes_Livres');

        // Vendedor: o dono do time, ou quem liberou o jogador (livres).
        let loginVendedor = null;
        if(ehLivres && dadosDoAlvo.origem_livre) loginVendedor = dadosDoAlvo.origem_livre;
        else loginVendedor = Object.keys(usuarios).find(u => usuarios[u].timeAtual === timeDoAlvo);

        let updates = {};

        // Dinheiro: tira do comprador, paga o vendedor.
        updates[`ligas/${ligaLogada}/usuarios/${loginComprador}/caixaClube`] = (comprador.caixaClube||0) - valorFinal;
        if(loginVendedor && usuarios[loginVendedor]) {
            updates[`ligas/${ligaLogada}/usuarios/${loginVendedor}/caixaClube`] = (usuarios[loginVendedor].caixaClube||0) + valorFinal;
            usuarios[loginVendedor].total_vendas_valor = (usuarios[loginVendedor].total_vendas_valor||0) + valorFinal;
            updates[`ligas/${ligaLogada}/usuarios/${loginVendedor}/total_vendas_valor`] = usuarios[loginVendedor].total_vendas_valor;
        }
        usuarios[loginComprador].total_compras = (usuarios[loginComprador].total_compras||0) + 1;
        updates[`ligas/${ligaLogada}/usuarios/${loginComprador}/total_compras`] = usuarios[loginComprador].total_compras;

        // Limpa a mesa de leilão
        let snapTodasProps = await db.ref(`ligas/${ligaLogada}/mercado_propostas/${idAlvo}`).once('value');
        let todas = snapTodasProps.val()||{};
        Object.keys(todas).forEach(l => updates[`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${l}`] = null);
        let idMsg = "msg_" + Date.now();

        // Bifurcação: empréstimo ou compra definitiva (livres só vendem).
        if (lance.tipo_negocio === 'emprestimo' && !ehLivres) {
            dadosDoAlvo.status_emprestimo = {
                time_origem: timeDoAlvo,
                rodadas_restantes: lance.duracao_rodadas
            };
            updates[`banco_global_times/${timeDoAlvo}/jogadores/${idAlvo}`] = null;
            updates[`banco_global_times/${timeComprador}/jogadores/${idAlvo}`] = dadosDoAlvo;
            updates[`ligas/${ligaLogada}/emprestimos_ativos/${idAlvo}`] = {
                jogador_id: idAlvo,
                time_origem: timeDoAlvo,
                time_destino: timeComprador,
                rodadas_restantes: lance.duracao_rodadas
            };
            updates[`ligas/${ligaLogada}/caixa_mensagens/${loginComprador}/${idMsg}`] = {
                tipo: 'sucesso',
                texto: `Sua proposta de EMPRÉSTIMO por ${dadosDoAlvo.nome} foi ACEITA! Ele jogará por ${lance.duracao_rodadas} rodadas pelo seu clube.`,
                data: new Date().toISOString()
            };
        } else {
            // Venda definitiva: remove de TODOS os times antes de adicionar.
            for(let tCheck in banco){
                if(banco[tCheck].jogadores && banco[tCheck].jogadores[idAlvo]){
                    updates[`banco_global_times/${tCheck}/jogadores/${idAlvo}`] = null;
                }
            }
            let jogadorLimpo = {...dadosDoAlvo};
            delete jogadorLimpo.origem_livre;
            delete jogadorLimpo.time_origem;
            delete jogadorLimpo.origem_olheiro;
            delete jogadorLimpo.data_entrada_livre;
            delete jogadorLimpo.data_descoberta;
            updates[`banco_global_times/${timeComprador}/jogadores/${idAlvo}`] = jogadorLimpo;

            if(dadosTroca && lance.id_jogador_oferecido) {
                updates[`banco_global_times/${timeComprador}/jogadores/${lance.id_jogador_oferecido}`] = null;
                updates[`banco_global_times/${timeDoAlvo}/jogadores/${lance.id_jogador_oferecido}`] = dadosTroca;
            }

            updates[`ligas/${ligaLogada}/caixa_mensagens/${loginComprador}/${idMsg}`] = {
                tipo: 'sucesso',
                texto: `A sua oferta de COMPRA por ${dadosDoAlvo.nome} foi ACEITA! O jogador é seu em definitivo.`,
                data: new Date().toISOString()
            };
        }

        // Histórico
        updates[`ligas/${ligaLogada}/historico_transferencias/${Date.now()}_${Math.floor(Math.random()*1000)}`] = {
            jogador_nome: dadosDoAlvo.nome, jogador_id: idAlvo, time_origem: timeDoAlvo, time_destino: timeComprador, valor: valorFinal, tipo: lance.tipo_negocio === 'emprestimo' && !ehLivres ? 'emprestimo' : 'compra', data: new Date().toISOString()
        };

        await db.ref().update(updates);
        alert(lance.tipo_negocio === 'emprestimo' && !ehLivres ? "🤝 Empréstimo Fechado! O dinheiro foi transferido." : `✅ Vendido! ${dadosDoAlvo.nome} por ${formatarDinheiro(valorFinal)}`);
        await db.ref(`ligas/${ligaLogada}/jornal/${Date.now()}`).set({
          tipo: "mercado",
          texto: `💰 MERCADO AGITADO! O ${timeComprador.replace(/_/g,' ')} comprou ${dadosDoAlvo.nome} do ${timeDoAlvo.replace(/_/g,' ')} por ${formatarDinheiro(valorFinal)}! A torcida foi à loucura!`,
          time: timeComprador,
          data: new Date().toISOString()
        });
        carregarMundo();
    } catch(e) {
        console.error(e);
        alert("Erro no servidor ao processar o contrato.");
    }
};

// ========================================================
// REFINAMENTO DE UI: CABEÇALHO RETRÁTIL & ANIMAÇÕES
// ========================================================
(function otimizarInterfaceMobile() {
    // 1. Cabeçalho Inteligente (Some ao descer, aparece ao subir)
    let lastScrollTop = 0;
    window.addEventListener("scroll", function() {
        let currentScroll = window.pageYOffset || document.documentElement.scrollTop;

        // Busca a barra do topo (Tenta achar pelas tags/classes mais comuns)
        let header = document.querySelector('header') || document.querySelector('.topbar') || document.body.firstElementChild;

        if (header && window.innerWidth <= 768) {
            header.style.transition = "margin-top 0.3s ease-in-out";
            header.style.position = "sticky";
            header.style.top = "0";
            header.style.zIndex = "999";

            if (currentScroll > lastScrollTop && currentScroll > 60) {
                header.style.marginTop = `-${header.offsetHeight}px`; // Esconde
            } else {
                header.style.marginTop = "0px"; // Mostra
            }
        }
        lastScrollTop = currentScroll <= 0 ? 0 : currentScroll;
    }, false);

    // 2. Feedback Visual para o Cálculo de Empréstimo
    let oldAtualizarValor = window.atualizarValorEmprestimo;
    if (oldAtualizarValor) {
        window.atualizarValorEmprestimo = function() {
            oldAtualizarValor(); // Executa o cálculo original
            let inputBox = document.getElementById('input-valor-proposta');
            if (inputBox) {
                // Efeito piscar verde para indicar que o preço mudou automaticamente!
                inputBox.style.transition = "background 0.3s";
                inputBox.style.background = "rgba(0, 184, 83, 0.3)";
                setTimeout(() => inputBox.style.background = "#111", 400);
            }
        };
    }
})();

// ==========================================
// FUNÇÕES DO BANCO CENTRAL (UI MODERNA E CONTRATOS)
// ==========================================

// 1. MODAL DE DEPÓSITO E SAQUE (Adeus Prompts feios!)
window.abrirModalCaixaEletronico = function(acao, saldoCofre) {
    let titulo = acao === 'depositar' ? '📥 Depositar no Cofre' : '📤 Sacar do Cofre';
    let max = acao === 'depositar' ? saldoAtual : saldoCofre;
    let desc = acao === 'depositar' ? 'Guarde seu dinheiro para render juros ou emprestar.' : 'Resgate seu fundo de investimento para o caixa do clube.';

    let modal = document.createElement('div');
    modal.id = 'modal-caixa-eletronico';
    modal.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10001; display:flex; justify-content:center; align-items:center;";

    modal.innerHTML = `
        <div style="background:#1a1a1a; width:90%; max-width:400px; border-radius:8px; border:1px solid #444; padding:20px;">
            <h2 style="color:${acao === 'depositar' ? 'var(--verde-campo)' : '#ff8c00'}; margin-top:0;">${titulo}</h2>
            <p style="color:#888; font-size:13px;">${desc}</p>
            <div style="margin-bottom:15px;">
                <label style="color:#aaa; font-size:12px;">Valor (Disponível: ${formatarDinheiro(max)})</label>
                <input type="number" id="input-valor-caixa" placeholder="Ex: 5000000" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
            </div>
            <div style="display:flex; gap:10px;">
                <button onclick="confirmarCaixaEletronico('${acao}', ${max}, ${saldoCofre})" style="flex:1; padding:10px; background:var(--verde-campo); color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Confirmar</button>
                <button onclick="document.getElementById('modal-caixa-eletronico').remove()" style="flex:1; padding:10px; background:#444; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Cancelar</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
};

window.confirmarCaixaEletronico = function(acao, maxDisponivel, saldoAtualCofre) {
    let valor = parseInt(document.getElementById('input-valor-caixa').value);
    if (isNaN(valor) || valor <= 0) return alert("Por favor, insira um valor válido.");
    if (valor > maxDisponivel) return alert("Você não tem saldo suficiente para esta operação!");

    let meuTime = dadosUsuario.timeAtual;
    let updates = {};

    if (acao === 'depositar') {
        saldoAtual -= valor;
        let novoSaldo = saldoAtualCofre + valor;
        updates[`ligas/${ligaLogada}/usuarios/${userLogado}/caixaClube`] = saldoAtual;
        updates[`ligas/${ligaLogada}/banco_investidores/${meuTime}`] = { saldo: novoSaldo, dono_login: userLogado, is_ia: false };

        // ⚡ ATUALIZAÇÃO INSTANTÂNEA LOCAL:
        fundosInvestimentoGlobais[meuTime] = { saldo: novoSaldo, dono_login: userLogado, is_ia: false };
    } else {
        saldoAtual += valor;
        let novoSaldo = saldoAtualCofre - valor;
        updates[`ligas/${ligaLogada}/usuarios/${userLogado}/caixaClube`] = saldoAtual;
        if (novoSaldo > 0) {
            updates[`ligas/${ligaLogada}/banco_investidores/${meuTime}/saldo`] = novoSaldo;
            fundosInvestimentoGlobais[meuTime].saldo = novoSaldo; // ⚡ ATUALIZAÇÃO INSTANTÂNEA LOCAL
        } else {
            updates[`ligas/${ligaLogada}/banco_investidores/${meuTime}`] = null;
            delete fundosInvestimentoGlobais[meuTime]; // ⚡ Remove da lista na hora
        }
    }

    db.ref().update(updates).then(() => {
        document.getElementById('modal-caixa-eletronico').remove();
        document.getElementById('saldo-treinador').innerText = formatarDinheiro(saldoAtual);

        // ⚡ Manda a aba "Cofre" se redesenhar instantaneamente com os novos valores!
        window.renderListaTransacoes('banco');

        let divSucesso = document.createElement('div');
        divSucesso.style.cssText = "position:fixed; top:20px; right:20px; background:var(--verde-campo); color:#fff; padding:15px; border-radius:4px; z-index:10002; font-weight:bold; box-shadow: 0 4px 6px rgba(0,0,0,0.3);";
        divSucesso.innerText = "Transação realizada com sucesso!";
        document.body.appendChild(divSucesso);
        setTimeout(() => divSucesso.remove(), 3000);

        carregarMundo();
    });
};

// 2. MODAL DE EMPRÉSTIMO (O CONTRATO)
window.abrirModalEmprestimoFinanceiro = function(nomeCredor, maxCredor, isBancoCentral) {
    // Regras Duras do Banco Central vs Investidores Comuns
    let limiteEmprestimo = isBancoCentral ? Math.min(20000000, maxCredor) : maxCredor; // Banco Central limita a 20 Milhões
    let taxaBase = isBancoCentral ? 0.05 : 0.02; // Banco Central cobra 5% por rodada, players cobram 2%
    let infoJuros = isBancoCentral ? "Juros Altos (5% por rodada)" : "Juros Amigáveis (2% por rodada)";

    let modal = document.createElement('div');
    modal.id = 'modal-emprestimo-fin';
    modal.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10001; display:flex; justify-content:center; align-items:center;";

    modal.innerHTML = `
        <div style="background:#1a1a1a; width:90%; max-width:450px; border-radius:8px; border:1px solid #444; padding:20px;">
            <h2 style="color:#dc3545; margin-top:0;">💸 Contrato de Crédito</h2>
            <p style="color:#888; font-size:12px;">Credor: <strong style="color:#fff;">${nomeCredor.replace(/_/g, ' ')}</strong><br>Regra: ${infoJuros}</p>

            <div style="margin-bottom:15px;">
                <label style="color:#aaa; font-size:12px;">Valor Desejado (Limite: ${formatarDinheiro(limiteEmprestimo)})</label>
                <input type="number" id="input-valor-emp" onkeyup="simularJurosFin(${taxaBase})" placeholder="Ex: 5000000" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
            </div>

            <div style="margin-bottom:15px;">
                <label style="color:#aaa; font-size:12px;">Prazo de Pagamento (Rodadas)</label>
                <select id="select-prazo-emp" onchange="simularJurosFin(${taxaBase})" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; margin-top:5px;">
                    <option value="5">5 Rodadas</option>
                    <option value="10">10 Rodadas</option>
                    <option value="20">20 Rodadas</option>
                </select>
            </div>

            <div style="background:#111; padding:12px; border-radius:6px; font-size:13px; color:#aaa; margin-bottom:15px; border-left:3px solid #dc3545;">
                Valor a Devolver: <strong id="sim-devolver" style="color:#dc3545;">R$ 0,00</strong><br>
                Desconto por Rodada: <strong id="sim-parcela" style="color:#fff;">R$ 0,00</strong><br>
                <small style="color:#666; display:block; margin-top:5px;">⚠️ Em caso de falência, seus jogadores serão penhorados.</small>
            </div>

            <div style="display:flex; gap:10px;">
                <button onclick="confirmarEmprestimoFin('${nomeCredor}', ${limiteEmprestimo}, ${taxaBase})" style="flex:1; padding:10px; background:#dc3545; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Assinar e Receber</button>
                <button onclick="document.getElementById('modal-emprestimo-fin').remove()" style="flex:1; padding:10px; background:#444; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Cancelar</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);
};

window.simularJurosFin = function(taxaBase) {
    let valor = parseInt(document.getElementById('input-valor-emp').value) || 0;
    let rodadas = parseInt(document.getElementById('select-prazo-emp').value) || 5;

    let taxaTotal = taxaBase * rodadas;
    let valorTotal = valor + (valor * taxaTotal);
    let parcela = valorTotal / rodadas;

    document.getElementById('sim-devolver').innerText = formatarDinheiro(valorTotal);
    document.getElementById('sim-parcela').innerText = formatarDinheiro(parcela);
};

window.confirmarEmprestimoFin = function(nomeCredor, maxCredor, taxaBase) {
    let valor = parseInt(document.getElementById('input-valor-emp').value);
    let rodadas = parseInt(document.getElementById('select-prazo-emp').value);

    if (isNaN(valor) || valor <= 0) return alert("Insira um valor válido.");
    if (valor > maxCredor) return alert("Este credor não possui ou não libera este limite.");

    let taxaTotal = taxaBase * rodadas;
    let valorTotalDevido = valor + (valor * taxaTotal);
    let parcela = Math.round(valorTotalDevido / rodadas);

    let updates = {};
    let idDivida = "divida_" + Date.now();
    let meuTime = dadosUsuario.timeAtual;

    // 1. Você recebe o dinheiro na hora
    saldoAtual += valor;
    updates[`ligas/${ligaLogada}/usuarios/${userLogado}/caixaClube`] = saldoAtual;

    // 2. Tira o dinheiro do cofre do credor
    let saldoAntigoCredor = fundosInvestimentoGlobais[nomeCredor].saldo;
    let novoSaldoCredor = saldoAntigoCredor - valor;
    updates[`ligas/${ligaLogada}/banco_investidores/${nomeCredor}/saldo`] = novoSaldoCredor;

    // ⚡ ATUALIZAÇÃO INSTANTÂNEA LOCAL
    fundosInvestimentoGlobais[nomeCredor].saldo = novoSaldoCredor;

    // 3. Registra o Contrato no Cartório (Para o Motor P2P cobrar)
    updates[`ligas/${ligaLogada}/dividas_financeiras/${idDivida}`] = {
        devedor: meuTime,
        credor: nomeCredor,
        valor_total: valorTotalDevido,
        parcela_rodada: parcela,
        rodadas_restantes: rodadas
    };

    db.ref().update(updates).then(() => {
        document.getElementById('modal-emprestimo-fin').remove();
        document.getElementById('saldo-treinador').innerText = formatarDinheiro(saldoAtual);

        // ⚡ Manda a aba "Cofre" se redesenhar e atualizar o limite do credor na hora!
        window.renderListaTransacoes('banco');

        let divSucesso = document.createElement('div');
        divSucesso.style.cssText = "position:fixed; top:20px; right:20px; background:var(--verde-campo); color:#fff; padding:15px; border-radius:4px; z-index:10002; font-weight:bold; box-shadow: 0 4px 6px rgba(0,0,0,0.3);";
        divSucesso.innerText = "Empréstimo Aprovado! O dinheiro já está na conta.";
        document.body.appendChild(divSucesso);
        setTimeout(() => divSucesso.remove(), 4000);

        carregarMundo();
    });
};

// FUNÇÃO CONTRAPROPOSTA
window.abrirContraProposta = function(idAlvo, loginComprador){
    let prop = propostasRecebidasGlobais.find(p=>p.id_alvo===idAlvo && p.login_comprador===loginComprador);
    let valorOriginal = prop? prop.valor : 0;
    let cx = document.createElement('div');
    cx.id = 'modal-contraproposta';
    cx.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center; padding:15px; box-sizing:border-box;";
    cx.innerHTML = `<div style="background:#1a1a1a; width:100%; max-width:400px; border-radius:12px; border:2px solid #ff8c00; padding:20px; text-align:center; box-sizing:border-box;">
        <h3 style="color:#ff8c00; margin-top:0;">Contraproposta</h3>
        <p style="color:#ccc; font-size:14px;">Valor original: <strong>${formatarDinheiro(valorOriginal)}</strong><br>Digite uma contraproposta MAIOR:</p>
        <input type="number" id="input-contraproposta" value="${Math.round(valorOriginal*1.25)}" style="width:100%; padding:10px; background:#111; border:1px solid #333; color:#fff; border-radius:4px; box-sizing:border-box;">
        <div style="display:flex; gap:10px; margin-top:15px;">
            <button id="btn-enviar-contra" style="flex:1; padding:10px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Enviar</button>
            <button id="btn-fechar-contra" style="flex:1; padding:10px; background:#333; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Cancelar</button>
        </div>
    </div>`;
    document.body.appendChild(cx);
    document.getElementById('btn-fechar-contra').onclick = () => cx.remove();
    document.getElementById('btn-enviar-contra').onclick = () => {
        let novoValor = parseInt(document.getElementById('input-contraproposta').value);
        if(!novoValor || novoValor <= valorOriginal) return alert("Tem que ser MAIOR que a original!");
        cx.remove();
        db.ref(`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${userLogado}_contra_${Date.now()}`).set({
            time_comprador: dadosUsuario.timeAtual,
            valor_oferecido: novoValor,
            tipo_negocio: 'contraproposta',
            data_proposta: new Date().toISOString(),
            proposta_original_de: loginComprador
        }).then(()=> alert("Contraproposta enviada!"));
    };
};

// HISTÓRICO
window.carregarHistoricoMercado = function(){
    db.ref(`ligas/${ligaLogada}/historico_transferencias`).orderByChild('data').limitToLast(30).once('value').then(snap=>{
        let hist = snap.val()||{};
        let arr = Object.values(hist).sort((a,b)=> new Date(b.data) - new Date(a.data));
        let div = document.getElementById('area-historico-mercado');
        if(!div){ div = document.createElement('div'); div.id='area-historico-mercado'; document.querySelector('.card-time').appendChild(div); }
        if(arr.length===0){ div.innerHTML='<p style="color:#666; text-align:center;">Nenhuma transferência ainda.</p>'; return; }
        let html = '<table style="width:100%; font-size:12px;"><tr style="color:#888;"><th>Jogador</th><th>De</th><th>Para</th><th>Valor</th></tr>';
        arr.forEach(h=>{
            let de = (h.time_origem||'').replace(/_/g,' ').replace(ligaLogada,'').replace('Agentes Livres','Agentes Livres').trim();
            let para = (h.time_destino||'').replace(/_/g,' ').replace(ligaLogada,'').replace('Agentes Livres','Agentes Livres').trim();
            if(de.includes('BATISTA5')) de = de.replace('BATISTA5','');
            if(para.includes('BATISTA5')) para = para.replace('BATISTA5','');
            if(de === '') de = 'Clube';
            if(para === '' || para === 'Sem Clube') para = 'Sem Clube (Banco)';
            html+=`<tr style="border-bottom:1px solid #222;"><td style="color:#fff;">${h.jogador_nome}</td><td style="color:#aaa;">${de}</td><td style="color:var(--verde-campo);">${para}</td><td style="color:#ff8c00;">${formatarDinheiro(h.valor)}</td></tr>`;
        });
        html+='</table>';
        div.innerHTML = html;
    });
};

window.resetarFiltroMercado = function(){
    window.filtroForcadoAgentesLivres = false;
    document.getElementById('busca-jogador').value = '';
    let selectClube = document.getElementById('filtro-clube');
    if(selectClube) selectClube.value = 'TODOS_CLUBES';
    let selectPos = document.getElementById('filtro-posicao');
    if(selectPos) selectPos.value = 'TODOS';
    renderizarMercado();
};

window.filtrarAgentesLivres = function(){
    document.getElementById('busca-jogador').value = '';
    let selectClube = document.getElementById('filtro-clube');
    if(selectClube){
        let opcaoAgentes = [...selectClube.options].find(o=>o.value.includes('Agentes_Livres'));
        if(opcaoAgentes){
            selectClube.value = opcaoAgentes.value;
        } else {
            // Se não tem agentes livres na lista (banco vazio), força mesmo assim
            selectClube.value = `Agentes_Livres_${ligaLogada}`;
        }
    }
    window.filtroForcadoAgentesLivres = true;
    renderizarMercado('AGENTES_LIVRES');
};

window.trocarSubAbaMercado = function(aba){
    let divTodos = document.getElementById('subaba-todos');
    let divLivres = document.getElementById('subaba-livres');
    let divHist = document.getElementById('subaba-historico');
    let tabela = document.getElementById('tabela-mercado') || document.querySelector('table.tabela-ranking');
    // Move a tabela para dentro da subaba todos se ainda estiver fora
    if(tabela && divTodos &&!divTodos.contains(tabela)) divTodos.appendChild(tabela.parentElement? tabela.parentElement : tabela);
    if(divTodos) divTodos.style.display = aba==='todos'?'block':'none';
    if(divLivres) divLivres.style.display = aba==='livres'?'block':'none';
    if(divHist) divHist.style.display = aba==='historico'?'block':'none';
    document.getElementById('aba-btn-todos').style.background = aba==='todos'?'var(--verde-campo)':'#2a2a2a';
    document.getElementById('aba-btn-livres').style.background = aba==='livres'?'var(--verde-campo)':'#2a2a2a';
    document.getElementById('aba-btn-historico').style.background = aba==='historico'?'var(--verde-campo)':'#2a2a2a';
    if(aba==='livres') filtrarAgentesLivresSubAba();
    if(aba==='historico') carregarHistoricoMercado();
    if(aba==='todos') { window.filtroForcadoAgentesLivres=false; renderizarMercado(); }
};
window.filtrarAgentesLivresSubAba = function(){
    let div = document.getElementById('lista-agentes-livres');
    if(!div) return;
    let livres = todosJogadores.filter(j=> j.timeCru && j.timeCru.includes('Agentes_Livres'));
    if(livres.length===0){ div.innerHTML='<p style="color:#666; text-align:center; padding:20px;">Nenhum agente livre. Envie seu olheiro para buscar lendas ou libere jogadores no mercado!</p>'; return; }
    div.innerHTML = livres.map(j=> `<div style="background:#1a1a1a; border:1px solid ${j.nome.includes('Lenda')||Object.keys(BANCO_LENDAS).some(k=>j.nome.includes(BANCO_LENDAS[k].nome))?'gold':'#333'}; padding:10px; border-radius:6px;">
        <strong style="color:#fff;">${j.nome} ${j.nome.includes('Lenda')||j.forca>=18?'⭐':''}</strong><br><small style="color:#aaa;">${j.posicao} | OVR ${j.forca} | ${j.clube}</small><br>
        <span style="color:var(--verde-campo); font-weight:bold;">${formatarDinheiro(j.valor)}</span><br>
        <button onclick="fazerProposta('${j.id_banco}')" style="width:100%; margin-top:6px; background:#ff8c00; color:#fff; border:none; padding:6px; border-radius:4px; cursor:pointer;">Negociar</button>
    </div>`).join('');
};
// Redireciona o botão antigo para a nova sub-aba
window.filtrarAgentesLivres = function(){ trocarSubAbaMercado('livres'); };
window.resetarFiltroMercado = function(){
    window.filtroForcadoAgentesLivres=false;
    let busca = document.getElementById('busca-jogador'); if(busca) busca.value='';
    let sel = document.getElementById('filtro-clube'); if(sel) sel.value='TODOS_CLUBES';
    let selPos = document.getElementById('filtro-posicao'); if(selPos) selPos.value='TODOS';
    renderizarMercado();
};

// OLHEIRO COMO SUB-ABA DO MERCADO
const trocarOriginal = window.trocarSubAbaMercado;
window.trocarSubAbaMercado = function(aba){
    if(trocarOriginal) trocarOriginal(aba);
    // Esconde todas
    ['todos','livres','historico','olheiro'].forEach(a=>{
        let el = document.getElementById('subaba-'+a);
        if(el) el.style.display = a===aba?'block':'none';
        let btn = document.getElementById('aba-btn-'+a);
        if(btn) btn.style.background = a===aba?'var(--verde-campo)':'#2a2a2a';
    });
    if(aba==='olheiro' && typeof carregarOlheiro === 'function'){
        carregarOlheiro();
    }
    if(aba==='todos'){
        let tabela = document.getElementById('tabela-mercado') || document.querySelector('table.tabela-ranking');
        let dest = document.getElementById('subaba-todos');
        if(tabela && dest &&!dest.contains(tabela)) dest.appendChild(tabela.parentElement? tabela.parentElement : tabela);
    }
};


window.abrirOpcoesMeuJogador = function(idJogador) {
    let j = todosJogadores.find(x => x.id_banco === idJogador);
    if(!j) return;

    // Se já está nos Agentes Livres
    if(j.timeCru && j.timeCru.includes('Agentes_Livres')){
        let cxConf = document.createElement('div');
        cxConf.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center;";
        cxConf.innerHTML = `
            <div style="background:#1a1a1a; width:90%; max-width:400px; border-radius:12px; border:2px solid #00b853; padding:20px; text-align:center;">
                <div style="font-size:40px; margin-bottom:10px;">🔙</div>
                <h3 style="color:#00b853; margin-top:0;">Resgatar Jogador</h3>
                <p style="color:#ccc; font-size:14px; margin-bottom:20px;">O jogador <strong>${j.nome}</strong> está nos Agentes Livres.<br><br>Deseja remover ele de lá e trazer de volta para o seu elenco (${dadosUsuario.timeAtual.replace(/_/g,' ')})?</p>
                <div style="display:flex; gap:10px;">
                    <button id="btn-conf-resgate" style="flex:1; padding:10px; background:#00b853; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Sim, Resgatar</button>
                    <button id="btn-canc-resgate" style="flex:1; padding:10px; background:#333; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Cancelar</button>
                </div>
            </div>
        `;
        document.body.appendChild(cxConf);
        document.getElementById('btn-canc-resgate').onclick = () => cxConf.remove();
        document.getElementById('btn-conf-resgate').onclick = () => { cxConf.remove(); window.removerDeAgentesLivres(idJogador); };
        return;
    }

    // Se é do meu time
    let ehMeu = (j.timeCru === dadosUsuario.timeAtual) || (j.clube === dadosUsuario.timeAtual.replace(/_/g,' '));
    if(!ehMeu){
        return window.fazerProposta(idJogador);
    }

    // O Jogador está no elenco e vamos mandar pros Agentes Livres
    let cxConf = document.createElement('div');
    cxConf.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center;";
    cxConf.innerHTML = `
        <div style="background:#1a1a1a; width:90%; max-width:400px; border-radius:12px; border:2px solid #ff8c00; padding:20px; text-align:center;">
            <div style="font-size:40px; margin-bottom:10px;">📤</div>
            <h3 style="color:#ff8c00; margin-top:0;">Liberar Jogador</h3>
            <p style="color:#ccc; font-size:14px; margin-bottom:20px;">Deseja colocar <strong>${j.nome}</strong> (OVR ${j.forca}) nos Agentes Livres?</p>
            <div style="text-align:left; background:#111; padding:10px; border-radius:6px; font-size:12px; color:#aaa; margin-bottom:20px;">
                • Ele sairá do seu time imediatamente.<br>
                • A Inteligência Artificial pode comprar ele pagando 70% do valor.<br>
                • Você poderá fazer contra-propostas e negociar (até 80%).
            </div>
            <div style="display:flex; gap:10px;">
                <button id="btn-conf-liberar" style="flex:1; padding:10px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Sim, Liberar</button>
                <button id="btn-canc-liberar" style="flex:1; padding:10px; background:#333; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Cancelar</button>
            </div>
        </div>
    `;
    document.body.appendChild(cxConf);
    document.getElementById('btn-canc-liberar').onclick = () => cxConf.remove();
    document.getElementById('btn-conf-liberar').onclick = () => { cxConf.remove(); window.colocarEmAgentesLivres(idJogador); };
};

window.colocarEmAgentesLivres = async function(idJogador){
    try{
        let timeAtual = dadosUsuario.timeAtual;
        let snapBanco = await db.ref(`banco_global_times/${timeAtual}/jogadores/${idJogador}`).once('value');
        let dadosJog = snapBanco.val();
        if(!dadosJog) return alert("Jogador não encontrado no seu elenco! Talvez já foi movido.");

        let valorOriginal = dadosJog.valor_mercado || 0;
        let isIA = timeAtual.startsWith("IA_") || (userLogado && userLogado.startsWith("IA_"));
        let valorComDesconto = isIA ? Math.round(valorOriginal * 0.8) : valorOriginal;

        // Mantém atributos e tudo
        let jogadorParaLivres = {
            nome: dadosJog.nome,
            posicoes: dadosJog.posicoes,
            atributos: dadosJog.atributos,
            valor_mercado: valorComDesconto,
            idade: dadosJog.idade || 20,
            estatisticas: dadosJog.estatisticas || {gols:0, assistencias:0, jogos:0},
            fadiga: dadosJog.fadiga || 0,
            time_origem: timeAtual,
            origem_livre: userLogado,
            data_entrada_livre: new Date().toISOString(),
            pro_player: dadosJog.pro_player || false,
            bonus_ranking: dadosJog.bonus_ranking || 0
        };

        let updates = {};
        updates[`banco_global_times/${timeAtual}/jogadores/${idJogador}`] = null;
        updates[`banco_global_times/Agentes_Livres_${ligaLogada}/jogadores/${idJogador}`] = jogadorParaLivres;
        updates[`banco_global_times/Agentes_Livres_${ligaLogada}/divisao`] = "Livre";
        updates[`ligas/${ligaLogada}/historico_transferencias/${Date.now()}_${idJogador}`] = {
            jogador_nome: dadosJog.nome,
            jogador_id: idJogador,
            time_origem: timeAtual,
            time_destino: `Agentes_Livres_${ligaLogada}`,
            valor: valorComDesconto,
            tipo: 'liberado',
            data: new Date().toISOString()
        };

        // Remove das titulares se estiver escalado
        let snapTit = await db.ref(`ligas/${ligaLogada}/usuarios/${userLogado}/titulares`).once('value');
        let titulares = snapTit.val()||[];
        let mudou = false;
        for(let i=0;i<titulares.length;i++){
            if(titulares[i]===idJogador){ titulares[i]=null; mudou=true; }
        }
        if(mudou){
            updates[`ligas/${ligaLogada}/usuarios/${userLogado}/titulares`] = titulares;
        }

        await db.ref().update(updates);
        alert(`✅ ${dadosJog.nome} enviado para Agentes Livres!\nValor: ${formatarDinheiro(valorComDesconto)} ${isIA?'(20% desconto IA)':''}`);
        carregarMundo();
    }catch(e){ console.error(e); alert("Erro ao mover: "+e.message); }
};

window.removerDeAgentesLivres = async function(idJogador){
    try{
        let snapLivre = await db.ref(`banco_global_times/Agentes_Livres_${ligaLogada}/jogadores/${idJogador}`).once('value');
        let dadosJog = snapLivre.val();
        if(!dadosJog) return alert("Jogador não está mais nos Agentes Livres!");

        if(dadosJog.origem_livre !== userLogado && dadosJog.time_origem !== dadosUsuario.timeAtual){
            return alert("Você só pode remover jogadores que você mesmo colocou!\nOrigem: "+(dadosJog.time_origem||'desconhecida'));
        }

        let updates = {};
        updates[`banco_global_times/Agentes_Livres_${ligaLogada}/jogadores/${idJogador}`] = null;
        updates[`banco_global_times/${dadosUsuario.timeAtual}/jogadores/${idJogador}`] = {
            nome: dadosJog.nome,
            posicoes: dadosJog.posicoes,
            atributos: dadosJog.atributos,
            valor_mercado: dadosJog.valor_mercado,
            idade: dadosJog.idade,
            estatisticas: dadosJog.estatisticas,
            fadiga: dadosJog.fadiga,
            pro_player: dadosJog.pro_player,
            bonus_ranking: dadosJog.bonus_ranking || 0
        };

        await db.ref().update(updates);
        alert(`✅ ${dadosJog.nome} voltou para o seu elenco!`);
        carregarMundo();
    }catch(e){ console.error(e); alert("Erro: "+e.message); }
};


window.filtrarAgentesLivresSubAba = function(){
    let div = document.getElementById('lista-agentes-livres');
    if(!div) return;
    let livres = todosJogadores.filter(j=> j.timeCru && j.timeCru.includes('Agentes_Livres'));
    if(livres.length===0){ div.innerHTML='<p style="color:#666; text-align:center; padding:20px;">Nenhum agente livre. Envie seu olheiro para buscar lendas ou libere jogadores no mercado!</p>'; return; }

    // 🟢 Identifica se o usuário não tem time para travar os botões e impedir bizarrices
    let isSemClube = (!dadosUsuario.timeAtual || dadosUsuario.timeAtual === "Sem Clube");

    div.innerHTML = livres.map(j=> {
        let isLenda = j.nome.includes('Lenda')|| Object.keys(typeof BANCO_LENDAS!=='undefined'?BANCO_LENDAS:{}).some(k=> j.nome.includes(BANCO_LENDAS[k].nome));
        let corBorda = isLenda?'gold':'#333';
        let botaoAcao = '';

        let btnNegociar = isSemClube
            ? `<button onclick="alert('Requer Clube para negociar.')" style="flex:1; background:#555; color:#aaa; border:none; padding:6px; border-radius:4px; cursor:not-allowed;">Requer Clube</button>`
            : `<button onclick="fazerProposta('${j.id_banco}')" style="flex:1; background:#ff8c00; color:#fff; border:none; padding:6px; border-radius:4px; cursor:pointer;">Negociar</button>`;

        if(j.clube==="Agentes Livres"){
            botaoAcao = `<div style="display:flex; gap:5px; margin-top:6px;">
                ${btnNegociar}
                ${isSemClube ? '' : `<button onclick="abrirOpcoesMeuJogador('${j.id_banco}')" style="flex:1; background:#333; color:#aaa; border:1px solid #555; padding:6px; border-radius:4px; cursor:pointer;">Meu? Remover</button>`}
            </div>`;
        } else {
            botaoAcao = btnNegociar.replace('flex:1', 'width:100%; margin-top:6px');
        }

        return `<div style="background:#1a1a1a; border:1px solid ${corBorda}; padding:10px; border-radius:6px;">
            <strong style="color:#fff;">${j.nome} ${isLenda?'⭐':''}</strong><br><small style="color:#aaa;">${j.posicao} | OVR ${j.forca} | ${j.clube}</small><br>
            <small style="color:#666;">Origem: ${(j.timeCru||'').replace(/_/g,' ')}</small><br>
            <span style="color:var(--verde-campo); font-weight:bold;">${formatarDinheiro(j.valor)}</span><br>
            ${botaoAcao}
        </div>`;
    }).join('');
};
// 3. CONTRA-PROPOSTA COM REGRA 50% / 80% E VISUAL CUSTOMIZADO
window.abrirContraProposta = function(idAlvo, loginComprador){
    let prop = propostasRecebidasGlobais.find(p=>p.id_alvo===idAlvo && p.login_comprador===loginComprador);
    if(!prop) return alert("Proposta não encontrada!");
    let valorOriginal = prop.valor;
    let jogador = todosJogadores.find(j=> j.id_banco===idAlvo);
    let valorMercado = jogador? jogador.valor : valorOriginal*2;

    let ehAgentesLivres = prop.timeCru && prop.timeCru.includes("Agentes_Livres");

    let textoExplica = ehAgentesLivres ?
        `A Máquina ofereceu 50% do valor. Faça uma contraproposta de no máximo 80% (${formatarDinheiro(valorMercado*0.8)}). Se pedir mais, ela desiste do negócio.` :
        `Digite o valor da sua contraproposta. Ela deve ser maior que a oferta original.`;

    let cxPrompt = document.createElement('div');
    cxPrompt.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center;";
    cxPrompt.innerHTML = `
        <div style="background:#1a1a1a; width:90%; max-width:400px; border-radius:12px; border:2px solid #ff8c00; padding:20px; box-shadow:0 10px 40px rgba(255,140,0,0.3); text-align:center;">
            <h3 style="color:#ff8c00; margin-top:0;">↩️ Fazer Contraproposta</h3>
            <div style="background:#111; padding:10px; border-radius:6px; font-size:13px; color:#aaa; margin-bottom:15px; text-align:left;">
                <strong style="color:#fff;">Oponente ofereceu:</strong> <span style="color:var(--verde-campo);">${formatarDinheiro(valorOriginal)}</span><br>
                <strong style="color:#fff;">Valor de Mercado:</strong> ${formatarDinheiro(valorMercado)}<br><br>
                ${textoExplica}
            </div>
            <input type="number" id="input-contra-prop" value="${Math.round(valorMercado*0.7)}" style="width:100%; padding:10px; margin-bottom:20px; background:#000; border:1px solid #444; color:#fff; border-radius:4px; font-size:16px;">
            <div style="display:flex; gap:10px;">
                <button id="btn-conf-contra" style="flex:1; padding:10px; background:#ff8c00; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Enviar Oferta</button>
                <button id="btn-canc-contra" style="flex:1; padding:10px; background:#333; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Cancelar</button>
            </div>
        </div>
    `;
    document.body.appendChild(cxPrompt);

    document.getElementById('btn-canc-contra').onclick = () => cxPrompt.remove();
    document.getElementById('btn-conf-contra').onclick = () => {
        let novoValorStr = document.getElementById('input-contra-prop').value;
        if(!novoValorStr) return;
        let novoValor = parseInt(novoValorStr);
        if(isNaN(novoValor) || novoValor <= valorOriginal) {
            alert("A contra-proposta tem que ser MAIOR que a oferta original!");
            return;
        }

        cxPrompt.remove();

        if(ehAgentesLivres){
            if(novoValor > valorMercado*0.8){
                // IA Recusou
                let cxRecusa = document.createElement('div');
                cxRecusa.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center;";
                cxRecusa.innerHTML = `
                    <div style="background:#1a1a1a; width:90%; max-width:400px; border-radius:12px; border:2px solid #dc3545; padding:20px; text-align:center;">
                        <h3 style="color:#dc3545; margin-top:0;">❌ A Máquina Recusou!</h3>
                        <p style="color:#ccc; font-size:14px; margin-bottom:20px;">Você pediu ${formatarDinheiro(novoValor)}, que ultrapassa o teto de 80% do valor do jogador. A diretoria da IA encerrou as negociações.</p>
                        <button id="btn-fim-negocio" style="width:100%; padding:10px; background:#dc3545; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Finalizar</button>
                    </div>
                `;
                document.body.appendChild(cxRecusa);
                document.getElementById('btn-fim-negocio').onclick = () => {
                    cxRecusa.remove();
                    db.ref(`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${loginComprador}`).remove();
                    carregarMundo();
                };
                return;
            } else {
                // IA Aceitou
                let cxAceite = document.createElement('div');
                cxAceite.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center;";
                cxAceite.innerHTML = `
                    <div style="background:#1a1a1a; width:90%; max-width:400px; border-radius:12px; border:2px solid #00b853; padding:20px; text-align:center;">
                        <h3 style="color:#00b853; margin-top:0;">✅ A Máquina Aceitou!</h3>
                        <p style="color:#ccc; font-size:14px; margin-bottom:20px;">A diretoria topou pagar os ${formatarDinheiro(novoValor)} que você pediu.</p>
                        <button id="btn-fechar-venda" style="width:100%; padding:10px; background:#00b853; color:#fff; border:none; border-radius:4px; font-weight:bold; cursor:pointer;">Fechar Venda</button>
                    </div>
                `;
                document.body.appendChild(cxAceite);
                document.getElementById('btn-fechar-venda').onclick = () => {
                    cxAceite.remove();
                    aceitarProposta(idAlvo, loginComprador, novoValor);
                };
                return;
            }
        }

        // Para proposta normal (não livres), envia contra-proposta
        db.ref(`ligas/${ligaLogada}/mercado_propostas/${idAlvo}/${userLogado}_contra_${Date.now()}`).set({
            time_comprador: dadosUsuario.timeAtual,
            valor_oferecido: novoValor,
            tipo_negocio: 'contraproposta',
            data_proposta: new Date().toISOString(),
            proposta_original_de: loginComprador,
            is_contra: true
        }).then(()=> {
            let cxFim = document.createElement('div');
            cxFim.style.cssText = "position:fixed; top:0; left:0; width:100%; height:100%; background:rgba(0,0,0,0.85); z-index:10005; display:flex; justify-content:center; align-items:center;";
            cxFim.innerHTML = `<div style="background:#1a1a1a; padding:20px; border-radius:8px; border:1px solid #ff8c00; text-align:center; color:#fff;">Contraproposta enviada ao clube interessado! Aguarde a resposta.</div>`;
            document.body.appendChild(cxFim);
            setTimeout(()=> { cxFim.remove(); carregarMundo(); }, 2500);
        });
    };
};
