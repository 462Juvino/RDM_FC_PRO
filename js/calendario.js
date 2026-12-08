// js/calendario.js

const ligaLogada = localStorage.getItem('treinadorLiga');
const userLogado = localStorage.getItem('treinadorUsuario');

if (!ligaLogada || !userLogado) window.location.href = "index.html";

let dadosUsuario = {};
let meuTimeObj = null;
let divisaoAtual = "A";
let calendarioCompleto = {}; // Guarda Série A ou B
let calendarioCopa = {};     // Guarda a Copa
let rodadaAtualSistema = 1;
let modoAtual = "camp";      // 'camp' ou 'copa'
window.treinadoresGlobais = {}; // 🟢 Mapeamento global de quem controla quem

window.addEventListener('DOMContentLoaded', () => {
    // 1º: Primeiro baixa a lista de todos os técnicos
    db.ref(`ligas/${ligaLogada}/usuarios`).once('value', snap => {
        const users = snap.val() || {};
        window.treinadoresGlobais = {};
        for(let key in users) {
            if(users[key].timeAtual && users[key].timeAtual !== "Sem Clube") {
                window.treinadoresGlobais[users[key].timeAtual] = users[key].nome;
            }
        }

        // 2º: Depois carrega o seu usuário
        dadosUsuario = users[userLogado];

        if(!dadosUsuario || dadosUsuario.timeAtual === "Sem Clube") {
            return window.location.href = "dashboard.html";
        }

        const nomeTimeFormatado = dadosUsuario.timeAtual.replace(/_/g, ' ');
        document.getElementById('nome-treinador').innerText = dadosUsuario.nome;
        document.getElementById('nome-time').innerText = nomeTimeFormatado;

        carregarTabela(dadosUsuario.timeAtual);
    });
});

async function carregarTabela(timeIdBanco) {
    try {
        const snapTime = await db.ref(`banco_global_times/${timeIdBanco}`).once('value');
        meuTimeObj = snapTime.val() || {};
        divisaoAtual = meuTimeObj.divisao || "A";

        const snapCalendario = await db.ref(`ligas/${ligaLogada}/calendario`).once('value');
        const cal = snapCalendario.val();

        if (!cal || (!cal.serieA && !cal.serieB)) {
            document.getElementById('container-jogos').innerHTML = `
                <div style="grid-column: 1 / -1; text-align: center; padding: 40px; background: #2a2a2a; border-radius: 8px; border: 1px dashed #555;">
                    <h3 style="color: #ff8c00;">Tabela Indisponível</h3>
                    <p style="color: #aaa;">A diretoria da Liga ainda não realizou o sorteio do calendário desta temporada.</p>
                </div>`;
            return;
        }

        calendarioCompleto = divisaoAtual === "B" && cal.serieB ? cal.serieB : (cal.serieA || {});
        calendarioCopa = cal.copa || {};
        rodadaAtualSistema = cal.rodadaAtual || 1;

        // 🟢 CORREÇÃO: Calcula a rodada exata do campeonato baseando-se na data de hoje!
        let dataHoje = new Date();
        let hojeDT = new Date(dataHoje.getFullYear(), dataHoje.getMonth(), dataHoje.getDate());

        if (calendarioCompleto) {
            for (let r = 1; r <= 38; r++) {
                let rodadaData = calendarioCompleto[`rodada_${r}`];
                if (rodadaData) {
                    let jogoExemplo = Object.values(rodadaData)[0];
                    if (jogoExemplo && jogoExemplo.data_jogo) {
                        let [dJ, mJ] = jogoExemplo.data_jogo.split(' ')[0].split('/');
                        let jogoDT = new Date(dataHoje.getFullYear(), parseInt(mJ)-1, parseInt(dJ));
                        if (jogoDT <= hojeDT) rodadaAtualSistema = r;
                    }
                }
            }
        }

        let lblRodada = document.getElementById('lbl-rodada-atual');
        if(lblRodada) lblRodada.innerText = rodadaAtualSistema;

        preencherSeletorRodadas();

    } catch (erro) {
        console.error("Erro Crítico no Calendário:", erro);
        document.getElementById('container-jogos').innerHTML = `<p style="color:#dc3545;">Erro de conexão com o campeonato.</p>`;
    }
}

// ----------------------------------------------------
// CONTROLE DE ABAS (CAMPEONATO vs COPA)
// ----------------------------------------------------
function mudarAbaCalendario(modo) {
    modoAtual = modo;
    document.getElementById('aba-camp').classList.remove('ativo');
    document.getElementById('aba-copa').classList.remove('ativo');
    document.getElementById(`aba-${modo}`).classList.add('ativo');

    document.getElementById('titulo-calendario').innerText = modo === 'camp' ? "Calendário Oficial 🗓️" : "Chaveamento da Copa ⚔️";
    document.getElementById('lbl-status-rodada').style.display = modo === 'camp' ? "inline" : "none";

    preencherSeletorRodadas();
}

function preencherSeletorRodadas() {
    const seletor = document.getElementById('seletor-rodada');
    seletor.innerHTML = "";

    let dataHoje = new Date();
    let hojeDT = new Date(dataHoje.getFullYear(), dataHoje.getMonth(), dataHoje.getDate());

    if (modoAtual === "camp") {
        const totalRodadas = Object.keys(calendarioCompleto).length;
        for (let i = 1; i <= totalRodadas; i++) {
            let opt = document.createElement('option');
            opt.value = `rodada_${i}`;
            opt.text = `Rodada ${i}`;
            if (i === rodadaAtualSistema) opt.selected = true;
            seletor.appendChild(opt);
        }
    } else {
        // MODO COPA
        const fases = Object.keys(calendarioCopa);
        if (fases.length === 0) {
            seletor.innerHTML = "<option value=''>Sorteio Pendente</option>";
        } else {
            // 🟢 CORREÇÃO: Descobre qual é a fase atual da Copa checando as datas
            let faseAtualCopa = fases[0];

            fases.forEach(fase => {
                let jogosFase = calendarioCopa[fase];
                if (jogosFase) {
                    let jogoExemplo = Object.values(jogosFase)[0];
                    if (jogoExemplo && jogoExemplo.data_jogo) {
                        let [dJ, mJ] = jogoExemplo.data_jogo.split(' ')[0].split('/');
                        let jogoDT = new Date(dataHoje.getFullYear(), parseInt(mJ)-1, parseInt(dJ));
                        if (jogoDT <= hojeDT) faseAtualCopa = fase;
                    }
                }
            });

            fases.forEach(fase => {
                let opt = document.createElement('option');
                opt.value = fase;
                // Ex: "oitavas" vira "Oitavas de Final"
                let textoFase = fase === 'oitavas' ? 'Oitavas de Final' : fase.charAt(0).toUpperCase() + fase.slice(1);
                opt.text = textoFase;
                if (fase === faseAtualCopa) opt.selected = true;
                seletor.appendChild(opt);
            });
        }
    }

    renderizarRodada();
}

function renderizarRodada() {
    const rodadaSelecionada = document.getElementById('seletor-rodada').value;
    const container = document.getElementById('container-jogos');
    container.innerHTML = "";

    if (!rodadaSelecionada) {
        container.innerHTML = `<p style="color:#aaa; text-align:center; width:100%;">Nenhum jogo para exibir.</p>`;
        return;
    }

    const jogos = modoAtual === "camp" ? calendarioCompleto[rodadaSelecionada] : calendarioCopa[rodadaSelecionada];

    if (!jogos) return;

    for (let idJogo in jogos) {
        let jogo = jogos[idJogo];
        let timeMandante = jogo.mandante.replace(/_/g, ' ');
        let timeVisitante = jogo.visitante.replace(/_/g, ' ');

        let ehMeuJogo = (jogo.mandante === dadosUsuario.timeAtual || jogo.visitante === dadosUsuario.timeAtual);
        let corBorda = ehMeuJogo ? "#ff8c00" : "#444";

        let subTitulo = modoAtual === "camp" ? "Campeonato Nacional" : "Copa Nacional";

        // 🟢 PREVINE O ERRO DA IA E DO ESCUDO NO TEXTO "Vencedor"
        let isMandanteDefinido = !jogo.mandante.includes("Vencedor");
        let isVisitanteDefinido = !jogo.visitante.includes("Vencedor");

        // 🏟️ FUNDO DE ESTÁDIO DINÂMICO COM FALLBACK AUTOMÁTICO DO CSS
        let urlEstadio = isMandanteDefinido ? (typeof getEstadio === 'function' ? getEstadio(jogo.mandante) : `estadios/${jogo.mandante}.jpg`) : "https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&q=80&w=800";

        let estadiosFallback = [
            "https://images.unsplash.com/photo-1522778119026-d647f0596c20?auto=format&fit=crop&q=80&w=800",
            "https://images.unsplash.com/photo-1508344928928-7165b67de128?auto=format&fit=crop&q=80&w=800",
            "https://images.unsplash.com/photo-1518605368461-1ee7e54363f8?auto=format&fit=crop&q=80&w=800",
            "https://images.unsplash.com/photo-1459865264687-595d652de67e?auto=format&fit=crop&q=80&w=800"
        ];

        // Pega um dos estadios bonitos de fallback com base no tamanho do nome do time
        let idxFall = jogo.mandante.length % estadiosFallback.length;
        let urlFallback = estadiosFallback[idxFall];

        // Camada escura por cima da foto. Deixa levemente mais escura pra destacar os escudos.
        let overlay = ehMeuJogo ? "rgba(42, 20, 0, 0.88), rgba(58, 37, 16, 0.95)" : "rgba(20, 20, 20, 0.88), rgba(15, 15, 15, 0.95)";

        // Magia do CSS: O primeiro URL tenta carregar. Se der 404, ele fica transparente e mostra o segundo URL (unsplash)!
        let destaqueBackground = `background: linear-gradient(${overlay}), url('${urlEstadio}'), url('${urlFallback}'); background-size: cover, cover, cover; background-position: center, center, center;`;

        let donoM = "";
        let donoV = "";

        // Se ainda for um Vencedor genérico, não tenta carregar o escudo, exibe um escudo padrão
        let escudoMandante = isMandanteDefinido ? getEscudo(jogo.mandante) : "esculdos/default.png";
        let escudoVisitante = isVisitanteDefinido ? getEscudo(jogo.visitante) : "esculdos/default.png";

        if (isMandanteDefinido) {
            donoM = window.treinadoresGlobais[jogo.mandante] ? `<span style="font-size:10px; color:#ff8c00; font-weight:normal;">👤 ${window.treinadoresGlobais[jogo.mandante]}</span>` : `<span style="font-size:10px; color:#888; font-weight:normal;">🤖 IA</span>`;
        }

        if (isVisitanteDefinido) {
            donoV = window.treinadoresGlobais[jogo.visitante] ? `<span style="font-size:10px; color:#ff8c00; font-weight:normal;">👤 ${window.treinadoresGlobais[jogo.visitante]}</span>` : `<span style="font-size:10px; color:#888; font-weight:normal;">🤖 IA</span>`;
        }

        container.innerHTML += `
            <div style="${destaqueBackground} border: 1px solid ${corBorda}; border-radius: 8px; padding: 15px; display: flex; flex-direction: column; align-items: center; justify-content: center; box-shadow: 0 6px 15px rgba(0,0,0,0.5);">

                <div style="width: 100%; display: flex; justify-content: space-between; font-size: 11px; color: #aaa; margin-bottom: 15px; text-transform: uppercase; letter-spacing: 1px;">
                    <span>${ehMeuJogo ? `<strong style="color: #ff8c00; text-shadow:0 0 5px #000;">⭐ Seu Jogo - ${subTitulo}</strong>` : `<span style="text-shadow:0 0 5px #000;">${subTitulo}</span>`}</span>
                    <span style="color: var(--verde-campo); font-weight: bold; text-shadow:0 0 5px #000;">📅 ${jogo.data_jogo || "Data a definir"}</span>
                </div>

                <div style="display: flex; justify-content: space-between; align-items: center; width: 100%; gap: 10px;">

                    <!-- MANDANTE -->
                    <div style="flex: 1; text-align: right; font-weight: bold; color: ${jogo.mandante === dadosUsuario.timeAtual ? '#fff' : '#eee'}; font-size: 16px; line-height:1.2; display: flex; align-items: center; justify-content: flex-end; gap: 12px;">
                        <div style="display: flex; flex-direction: column; text-shadow:0 2px 4px #000;">
                            <span>${timeMandante}</span>
                            ${donoM}
                        </div>
                        <img src="${escudoMandante}" onerror="this.onerror=null; this.src='https://cdn-icons-png.flaticon.com/512/1126/1126135.png';" style="width: 45px; height: 45px; object-fit: contain; filter: drop-shadow(0 4px 6px rgba(0,0,0,0.8)); flex-shrink: 0;">
                    </div>

                    <!-- VERSUS -->
                    <div style="background: rgba(0,0,0,0.6); padding: 6px 14px; border-radius: 6px; font-weight: bold; color: #888; border: 1px solid #333; font-size: 14px; box-shadow: 0 2px 5px rgba(0,0,0,0.5);">X</div>

                    <!-- VISITANTE -->
                    <div style="flex: 1; text-align: left; font-weight: bold; color: ${jogo.visitante === dadosUsuario.timeAtual ? '#fff' : '#eee'}; font-size: 16px; line-height:1.2; display: flex; align-items: center; justify-content: flex-start; gap: 12px;">
                        <img src="${escudoVisitante}" onerror="this.onerror=null; this.src='https://cdn-icons-png.flaticon.com/512/1126/1126135.png';" style="width: 45px; height: 45px; object-fit: contain; filter: drop-shadow(0 4px 6px rgba(0,0,0,0.8)); flex-shrink: 0;">
                        <div style="display: flex; flex-direction: column; text-shadow:0 2px 4px #000;">
                            <span>${timeVisitante}</span>
                            ${donoV}
                        </div>
                    </div>

                </div>

                ${jogo.jogado || jogo.linhaDoTempo
                    ? `<div style="margin-top: 15px; font-size: 13px; color: var(--verde-campo); background: rgba(0,0,0,0.6); padding: 5px 12px; border-radius: 6px; font-weight:bold; border: 1px solid var(--verde-campo); box-shadow:0 2px 5px rgba(0,0,0,0.5);">Placar Oficial: ${jogo.placarMandante} x${jogo.placarVisitante}</div>`
                    : `<div style="margin-top: 15px; font-size: 12px; color: #aaa; background: rgba(0,0,0,0.5); padding: 4px 10px; border-radius: 4px;">Aguardando Simulação</div>`
                }
            </div>
        `;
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