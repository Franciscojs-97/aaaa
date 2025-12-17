document.addEventListener('DOMContentLoaded', () => {

    // --- Mapeamento de Elementos da UI ---
    const ui = {
        employeeName: document.getElementById('employee-name'),
        grossSalary: document.getElementById('gross-salary'),
        monthSelect: document.getElementById('month-select'),
        yearSelect: document.getElementById('year-select'),
        daysTableBody: document.getElementById('days-table-body'),
        // Botões
        summaryBtn: document.getElementById('summary-btn'),
        fullSummaryBtn: document.getElementById('full-summary-btn'),
        pdfBtn: document.getElementById('pdf-btn'),
        excelBtn: document.getElementById('excel-btn'),
        clearMonthBtn: document.getElementById('clear-month-btn'),
        deleteAllBtn: document.getElementById('delete-all-btn'),
        // Resultados Mês
        diasUteisMes: document.getElementById('dias-uteis-mes'),
        bancoHorasMes: document.getElementById('banco-horas-mes'),
        horas50Mes: document.getElementById('horas-50-mes'),
        horas100Mes: document.getElementById('horas-100-mes'),
        dsrMes: document.getElementById('dsr-mes'),
        totalMes: document.getElementById('total-mes'),
        // Resultados Gerais
        bancoGeral: document.getElementById('banco-geral'),
        valor50Geral: document.getElementById('valor-50-geral'),
        valor100Geral: document.getElementById('valor-100-geral'),
        dsrGeral: document.getElementById('dsr-geral'),
        totalGeral: document.getElementById('total-geral'),
        // Modal de Resumo
        summaryModal: document.getElementById('summary-modal'),
        summaryModalTitle: document.getElementById('summary-modal-title'),
        modalCloseBtn: document.getElementById('modal-close-btn'),
        summaryDetails: document.getElementById('summary-details'),
        summaryTotalContainer: document.getElementById('summary-total-container'),
        copySummaryBtn: document.getElementById('copy-summary-btn'),
    };

    // --- Constantes de Configuração e Variáveis de Estado ---
    const config = {
        DIAS_SEMANA_PT: ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"],
        JORNADA_PADRAO_HORAS: { 1: 9, 2: 9, 3: 9, 4: 9, 5: 8, 6: 0, 0: 0 },
        MESES_PT: ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"],
    };
    let currentMonthData = {};

    // --- Módulos de Lógica ---
    const DataManager = {
        getKey: (year, month) => `horas_calc_${year}_${month}`,
        saveMonthData: (year, month, data) => {
            const key = DataManager.getKey(year, month);
            localStorage.setItem(key, JSON.stringify(data));
        },
        loadMonthData: (year, month) => {
            const key = DataManager.getKey(year, month);
            const data = localStorage.getItem(key);
            return data ? JSON.parse(data) : null;
        },
        deleteMonthData: (year, month) => {
            const key = DataManager.getKey(year, month);
            localStorage.removeItem(key);
        },
        deleteAllData: () => {
            Object.keys(localStorage)
                .filter(key => key.startsWith('horas_calc_'))
                .forEach(key => localStorage.removeItem(key));
        },
        getAllHistoricalData: () => {
            const totals = { banco_minutos: 0, valor_total_comum: 0, valor_total_feriado: 0, dsr: 0, total_geral: 0 };
            Object.keys(localStorage)
                .filter(key => key.startsWith('horas_calc_'))
                .forEach(key => {
                    const data = JSON.parse(localStorage.getItem(key));
                    if (data && data.resultados) {
                        for (const prop in totals) {
                            totals[prop] += data.resultados[prop] || 0;
                        }
                    }
                });
            return totals;
        }
    };
    const HourCalculator = {
        calculateMonthData: (salarioBruto, dailyEntries, diasUteis, diasNaoUteis) => {
            const custoHoraNormal = salarioBruto / 220.0;
            let [minPos50, minPos100, minNeg, bancoMin] = [0, 0, 0, 0];
            const logDiario = [];
            
            for (const [dateStr, entry] of Object.entries(dailyEntries)) {
                if (!entry.entrada || !entry.saida || entry.entrada.length < 5 || entry.saida.length < 5) {
                    entry.saldo_str = "";
                    entry.saldo_min = 0;
                    continue;
                }

                try {
                    const [hIn, mIn] = entry.entrada.split(':').map(Number);
                    const [hOut, mOut] = entry.saida.split(':').map(Number);
                    
                    let duracaoMin = ((hOut - hIn) * 60 + (mOut - mIn));
                    if (entry.intervalo) {
                        duracaoMin -= 60;
                    }

                    const date = new Date(dateStr + "T12:00:00Z");
                    const diaSemana = date.getUTCDay();
                    const jornadaEsperada = config.JORNADA_PADRAO_HORAS[diaSemana] || 0;
                    let saldoDiaMin = duracaoMin - (jornadaEsperada * 60);

                    if (entry.feriado && diaSemana >= 1 && diaSemana <= 5) {
                        minPos100 += duracaoMin;
                    } else {
                        if (saldoDiaMin > 0) {
                            if (diaSemana === 0 || diaSemana === 6 || entry.feriado || entry.cem_porcento) {
                                minPos100 += saldoDiaMin;
                            } else {
                                minPos50 += saldoDiaMin;
                            }
                        } else if (saldoDiaMin < 0) {
                            minNeg += Math.abs(saldoDiaMin);
                        }
                    }
                    
                    bancoMin += saldoDiaMin;
                    entry.saldo_min = saldoDiaMin;
                    entry.saldo_str = formatMinutes(saldoDiaMin);
                    
                    if(saldoDiaMin !== 0 || entry.feriado) {
                        logDiario.push({
                            data: dateStr,
                            dia_semana: config.DIAS_SEMANA_PT[diaSemana],
                            entrada: entry.entrada,
                            saida: entry.saida,
                            saldo_str: entry.saldo_str
                        });
                    }

                } catch (e) {
                    entry.saldo_str = "Erro";
                    entry.saldo_min = 0;
                }
            }
            
            let debito = minNeg;
            const ded50 = Math.min(minPos50, debito);
            minPos50 -= ded50;
            debito -= ded50;
            const ded100 = Math.min(minPos100, debito);
            minPos100 -= ded100;
            
            // AJUSTE PRINCIPAL: Calcular valor com base nos minutos (horas decimais)
            const horasDecimais50 = minPos50 / 60.0;
            const vComum = horasDecimais50 * custoHoraNormal * 1.5;

            const horasDecimais100 = minPos100 / 60.0;
            const vFeriado = horasDecimais100 * custoHoraNormal * 2.0;

            const vTotalExtras = vComum + vFeriado;
            const dsr = diasUteis > 0 ? (vTotalExtras / diasUteis) * diasNaoUteis : 0;
            const totalGeral = vTotalExtras + dsr;

            return {
                banco_minutos: bancoMin,
                total_min_comum: minPos50, valor_total_comum: vComum,
                total_min_feriado: minPos100, valor_total_feriado: vFeriado,
                dsr: dsr, total_geral: totalGeral,
                log_diario: logDiario, updated_entries: dailyEntries
            };
        }
    };
    const ReportGenerator = {
        generatePdf: (nome, salario, mes, ano, resultados) => {
            try {
                const { jsPDF } = window.jspdf;
                if (typeof jsPDF === 'undefined' || typeof jsPDF.API.autoTable === 'undefined') {
                    alert("Erro: A biblioteca de geração de PDF (jsPDF ou jsPDF-AutoTable) não pôde ser carregada. Verifique sua conexão com a internet ou se há algum bloqueador de scripts ativo.");
                    return;
                }
                if (!resultados || !Array.isArray(resultados.log_diario)) {
                    alert("Erro: Os dados do relatório (log diário) estão ausentes ou em formato inválido.");
                    return;
                }
                const doc = new jsPDF();
                doc.setFontSize(18);
                doc.text(`Relatório de Horas - ${mes}/${ano}`, 14, 22);
                doc.setFontSize(11);
                doc.text(`Funcionário: ${nome}`, 14, 30);
                doc.text(`Salário Base: ${formatCurrency(salario)}`, 14, 36);
                const tableColumn = ["Data", "Dia", "Entrada", "Saída", "Saldo"];
                const tableRows = [];
                resultados.log_diario.forEach(log => {
                    const rowData = [
                        new Date(log.data + "T12:00:00Z").toLocaleDateString('pt-BR'),
                        log.dia_semana,
                        log.entrada,
                        log.saida,
                        log.saldo_str
                    ];
                    tableRows.push(rowData);
                });
                doc.autoTable({ head: [tableColumn], body: tableRows, startY: 50 });
                let finalY = doc.lastAutoTable.finalY || 60;
                doc.setFontSize(12);
                doc.text("Resumo do Mês:", 14, finalY + 10);
                const summary = [
                    `Banco de Horas: ${formatMinutes(resultados.banco_minutos)}`,
                    `Horas 50%: ${formatMinutes(resultados.total_min_comum)} (${formatCurrency(resultados.valor_total_comum)})`,
                    `Horas 100%: ${formatMinutes(resultados.total_min_feriado)} (${formatCurrency(resultados.valor_total_feriado)})`,
                    `DSR: ${formatCurrency(resultados.dsr)}`,
                    `TOTAL A RECEBER: ${formatCurrency(resultados.total_geral)}`
                ];
                doc.setFontSize(10);
                doc.text(summary, 14, finalY + 16);
                doc.save(`Relatorio_${nome.replace(' ', '_')}_${ano}_${mes}.pdf`);
            } catch (error) {
                console.error("Erro ao gerar PDF:", error);
                alert(`Ocorreu um erro inesperado ao gerar o PDF. Por favor, verifique o console (F12) para mais detalhes.\n\nMensagem de erro: ${error.message}`);
            }
        },
        generateExcel: (nome, salario, mes, ano, resultados) => {
            const wb = XLSX.utils.book_new();
            const ws_data = [
                ["Relatório de Horas"],
                ["Funcionário:", nome, "", "Mês/Ano:", `${mes}/${ano}`],
                ["Salário Base:", formatCurrency(salario)],
                [],
                ["Data", "Dia", "Entrada", "Saída", "Saldo"],
                ...resultados.log_diario.map(log => [
                    new Date(log.data + "T12:00:00Z").toLocaleDateString('pt-BR'),
                    log.dia_semana,
                    log.entrada,
                    log.saida,
                    log.saldo_str
                ]),
                [],
                ["Resumo do Mês"],
                ["Banco de Horas", formatMinutes(resultados.banco_minutos)],
                ["Horas 50%", `${formatMinutes(resultados.total_min_comum)} (${formatCurrency(resultados.valor_total_comum)})`],
                ["Horas 100%", `${formatMinutes(resultados.total_min_feriado)} (${formatCurrency(resultados.valor_total_feriado)})`],
                ["DSR", formatCurrency(resultados.dsr)],
                ["TOTAL A RECEBER", formatCurrency(resultados.total_geral)]
            ];
            
            const ws = XLSX.utils.aoa_to_sheet(ws_data);
            XLSX.utils.book_append_sheet(wb, ws, "Relatório de Horas");
            XLSX.writeFile(wb, `Relatorio_${nome.replace(' ', '_')}_${ano}_${mes}.xlsx`);
        }
    };
    
    // --- Funções Auxiliares e de UI ---

    /**
     * Busca os feriados nacionais de um ano específico usando a BrasilAPI.
     * @param {number} ano - O ano para o qual buscar os feriados.
     * @returns {Promise<string[]>} Uma promessa que resolve para um array de datas de feriados no formato 'YYYY-MM-DD'.
     */
    async function buscarFeriados(ano) {
        try {
            // Faz a chamada à API para o ano especificado.
            const response = await fetch(`https://brasilapi.com.br/api/feriados/v1/${ano}`);
            
            // Verifica se a resposta da rede foi bem-sucedida.
            if (!response.ok) {
                console.error("Erro ao buscar feriados: A resposta da rede não foi 'ok'.");
                return []; // Retorna um array vazio em caso de erro.
            }
            
            // Converte a resposta para JSON.
            const feriados = await response.json();
            
            // Mapeia a resposta para retornar apenas as datas no formato que já usamos (YYYY-MM-DD).
            return feriados.map(feriado => feriado.date);

        } catch (error) {
            console.error("Ocorreu um erro na chamada da API de feriados:", error);
            return []; // Retorna um array vazio se ocorrer uma exceção.
        }
    }

    const formatMinutes = (mins) => {
        if (mins === null || isNaN(mins)) return "00:00";
        const sign = mins < 0 ? "-" : "+";
        const absMins = Math.abs(Math.round(mins));
        const hours = Math.floor(absMins / 60);
        const minutes = absMins % 60;
        if(mins === 0) return "00:00";
        return `${sign}${String(hours).padStart(2, '0')}:${String(minutes).padStart(2, '0')}`;
    };
    const formatCurrency = (value) => {
        return (value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
    };
    const populateSelectors = () => {
        const today = new Date();
        const currentYear = today.getFullYear();
        const currentMonth = today.getMonth();

        config.MESES_PT.forEach((month, index) => {
            const option = new Option(month, index);
            if (index === currentMonth) option.selected = true;
            ui.monthSelect.add(option);
        });

        for (let i = currentYear - 2; i <= currentYear + 5; i++) {
            const option = new Option(i, i);
            if (i === currentYear) option.selected = true;
            ui.yearSelect.add(option);
        }
    };
    
    // Função modificada para ser assíncrona e buscar feriados
    const generateTable = async () => {
        const year = parseInt(ui.yearSelect.value);
        const month = parseInt(ui.monthSelect.value);
        const daysInMonth = new Date(year, month + 1, 0).getDate();
        ui.daysTableBody.innerHTML = '';

        // Busca a lista de feriados para o ano selecionado.
        const feriadosDoAno = await buscarFeriados(year);

        for (let day = 1; day <= daysInMonth; day++) {
            const date = new Date(year, month, day);
            const dayOfWeek = date.getDay();
            const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const row = document.createElement('div');
            row.className = 'day-row';
            row.dataset.date = dateStr;
            
            // Verifica se a data atual está na lista de feriados.
            const isFeriado = feriadosDoAno.includes(dateStr);
            
            row.innerHTML = `
                <div style="flex: 2;"><span>${String(day).padStart(2, '0')}/${String(month + 1).padStart(2, '0')}/${year}</span></div>
                <div style="flex: 2;"><span>${config.DIAS_SEMANA_PT[dayOfWeek]}</span></div>
                <div style="flex: 1.5;"><input type="text" class="time-input" data-field="entrada" placeholder="HH:MM" maxlength="5"></div>
                <div style="flex: 1.5;"><input type="text" class="time-input" data-field="saida" placeholder="HH:MM" maxlength="5"></div>
                <div style="flex: 1.5;"><strong class="saldo-dia"></strong></div>
                <div style="flex: 1;"><input type="checkbox" data-field="intervalo" checked></div>
                <div style="flex: 1;"><input type="checkbox" data-field="feriado" ${isFeriado ? 'checked' : ''}></div>
                <div style="flex: 1;"><input type="checkbox" data-field="cem_porcento"></div>
            `;
            ui.daysTableBody.appendChild(row);
        }
        loadMonth();
    };

    const gatherDataFromUI = () => {
        const dailyEntries = {};
        ui.daysTableBody.querySelectorAll('.day-row').forEach(row => {
            const date = row.dataset.date;
            dailyEntries[date] = {
                entrada: row.querySelector('[data-field="entrada"]').value,
                saida: row.querySelector('[data-field="saida"]').value,
                intervalo: row.querySelector('[data-field="intervalo"]').checked,
                feriado: row.querySelector('[data-field="feriado"]').checked,
                cem_porcento: row.querySelector('[data-field="cem_porcento"]').checked,
            };
        });
        return dailyEntries;
    };
    const countWorkDays = () => {
        let diasUteis = 0, diasNaoUteis = 0;
        ui.daysTableBody.querySelectorAll('.day-row').forEach(row => {
            const date = new Date(row.dataset.date + "T12:00:00Z");
            const isFeriado = row.querySelector('[data-field="feriado"]').checked;
            if (date.getUTCDay() === 0 || isFeriado) {
                diasNaoUteis++;
            } else {
                diasUteis++;
            }
        });
        ui.diasUteisMes.textContent = diasUteis;
        return { diasUteis, diasNaoUteis };
    };
    const updateMonthResults = (results = {}) => {
        const {banco_minutos, total_min_comum, valor_total_comum, total_min_feriado, valor_total_feriado, dsr, total_geral, updated_entries} = results;

        ui.bancoHorasMes.textContent = formatMinutes(banco_minutos);
        ui.bancoHorasMes.className = banco_minutos > 0 ? 'saldo-positivo' : (banco_minutos < 0 ? 'saldo-negativo' : '');
        
        ui.horas50Mes.textContent = `${formatMinutes(total_min_comum)} (${formatCurrency(valor_total_comum)})`;
        ui.horas100Mes.textContent = `${formatMinutes(total_min_feriado)} (${formatCurrency(valor_total_feriado)})`;
        ui.dsrMes.textContent = formatCurrency(dsr);
        ui.totalMes.textContent = formatCurrency(total_geral);

        if(updated_entries){
            for(const [dateStr, entry] of Object.entries(updated_entries)) {
                const row = ui.daysTableBody.querySelector(`[data-date="${dateStr}"]`);
                if(row) {
                    const saldoEl = row.querySelector('.saldo-dia');
                    saldoEl.textContent = entry.saldo_str;
                    saldoEl.className = 'saldo-dia';
                    if(entry.saldo_min > 0) saldoEl.classList.add('saldo-positivo');
                    if(entry.saldo_min < 0) saldoEl.classList.add('saldo-negativo');
                }
            }
        }
    };
    const updateGeneralResults = () => {
        const totals = DataManager.getAllHistoricalData();
        ui.bancoGeral.textContent = formatMinutes(totals.banco_minutos);
        ui.bancoGeral.className = totals.banco_minutos > 0 ? 'saldo-positivo' : (totals.banco_minutos < 0 ? 'saldo-negativo' : '');
        ui.valor50Geral.textContent = formatCurrency(totals.valor_total_comum);
        ui.valor100Geral.textContent = formatCurrency(totals.valor_total_feriado);
        ui.dsrGeral.textContent = formatCurrency(totals.dsr);
        ui.totalGeral.textContent = formatCurrency(totals.total_geral);
    };
    
    // --- Funções do Modal de Resumo ---
    const showSummaryPopup = (isComplete = false) => {
        if (!currentMonthData || !Array.isArray(currentMonthData.log_diario) || currentMonthData.log_diario.length === 0) {
            alert("Nenhum dado calculado para exibir o resumo. Por favor, preencha os horários.");
            return;
        }

        let daysToShow;
        let summaryTitle;
        let totalLabel;
        let totalMinutes;
        let totalColorClass;

        if (isComplete) {
            summaryTitle = 'Resumo Completo do Mês';
            daysToShow = currentMonthData.log_diario.filter(log => log.saldo_str !== "" && log.saldo_str !== "00:00");
            totalLabel = 'Saldo Final do Mês:';
            totalMinutes = currentMonthData.banco_minutos || 0;
            totalColorClass = totalMinutes >= 0 ? 'saldo-positivo' : 'saldo-negativo';
        } else {
            summaryTitle = 'Resumo de Horas Extras';
            daysToShow = currentMonthData.log_diario.filter(log => log.saldo_str.startsWith('+'));
            totalLabel = 'Total de Horas Extras:';
            totalMinutes = (currentMonthData.total_min_comum || 0) + (currentMonthData.total_min_feriado || 0);
            totalColorClass = 'saldo-positivo';
        }
        
        if (daysToShow.length === 0) {
            alert(isComplete ? "Nenhum saldo (positivo ou negativo) foi registrado." : "Nenhuma hora extra foi registrada neste mês.");
            return;
        }

        let summaryText = `${summaryTitle}\n`;
        summaryText += "--------------------------------------------------\n";
        daysToShow.forEach(log => {
            const dateFormatted = new Date(log.data + "T12:00:00Z").toLocaleDateString('pt-BR');
            summaryText += `${dateFormatted} (${log.dia_semana}) | E: ${log.entrada} S: ${log.saida} = ${log.saldo_str}\n`;
        });

        ui.summaryModalTitle.textContent = summaryTitle;
        ui.summaryDetails.textContent = summaryText;
        
        ui.summaryTotalContainer.innerHTML = `
            <strong>${totalLabel}</strong>
            <span class="${totalColorClass}">${formatMinutes(totalMinutes)}</span>
        `;

        ui.copySummaryBtn.textContent = 'Copiar';
        ui.summaryModal.dataset.summaryType = isComplete ? 'full' : 'overtime';
        ui.summaryModal.classList.remove('hidden');
    };
    const hideSummaryPopup = () => {
        ui.summaryModal.classList.add('hidden');
    };
    const copySummaryToClipboard = () => {
        const summaryType = ui.summaryModal.dataset.summaryType;
        let textToCopy = ui.summaryDetails.textContent;
        
        let totalText;
        if (summaryType === 'full') {
            const totalMinutes = currentMonthData.banco_minutos || 0;
            totalText = `Saldo Final do Mês: ${formatMinutes(totalMinutes)}`;
        } else {
            const totalMinutes = (currentMonthData.total_min_comum || 0) + (currentMonthData.total_min_feriado || 0);
            totalText = `Total de Horas Extras: ${formatMinutes(totalMinutes)}`;
        }

        textToCopy += "--------------------------------------------------\n";
        textToCopy += totalText;

        navigator.clipboard.writeText(textToCopy).then(() => {
            ui.copySummaryBtn.textContent = 'Copiado!';
            setTimeout(() => { ui.copySummaryBtn.textContent = 'Copiar'; }, 2000);
        }).catch(err => {
            console.error('Erro ao copiar texto: ', err);
            alert("Não foi possível copiar o texto.");
        });
    };
    
    // --- Funções de Ação e Eventos Principais ---
    const handleCalculate = () => {
        const salario = parseFloat(ui.grossSalary.value);
        if (isNaN(salario) || salario <= 0) { return; }
        const { diasUteis, diasNaoUteis } = countWorkDays();
        const dailyEntries = gatherDataFromUI();
        currentMonthData = HourCalculator.calculateMonthData(salario, dailyEntries, diasUteis, diasNaoUteis);
        updateMonthResults(currentMonthData);
        saveMonth();
        updateGeneralResults();
    };
    const saveMonth = () => {
        const year = parseInt(ui.yearSelect.value);
        const month = parseInt(ui.monthSelect.value) + 1;
        const dataToSave = {
            nome: ui.employeeName.value,
            salario: ui.grossSalary.value,
            entradas: gatherDataFromUI(),
            resultados: currentMonthData
        };
        DataManager.saveMonthData(year, month, dataToSave);
    };
    const loadMonth = () => {
        const year = parseInt(ui.yearSelect.value);
        const month = parseInt(ui.monthSelect.value) + 1;
        const data = DataManager.loadMonthData(year, month);
        
        // Limpa apenas os campos de input, mas mantém os checkboxes de feriado
        ui.daysTableBody.querySelectorAll('input[type="text"]').forEach(i => i.value = '');
        ui.daysTableBody.querySelectorAll('.saldo-dia').forEach(s => s.textContent = '');

        if (data) {
            ui.employeeName.value = data.nome || '';
            ui.grossSalary.value = data.salario || '';
            if (data.entradas) {
                ui.daysTableBody.querySelectorAll('.day-row').forEach(row => {
                    const date = row.dataset.date;
                    if (data.entradas[date]) {
                        for (const field of ['entrada', 'saida']) {
                            row.querySelector(`[data-field="${field}"]`).value = data.entradas[date][field] || '';
                        }
                        for (const field of ['intervalo', 'feriado', 'cem_porcento']) {
                           const checkbox = row.querySelector(`[data-field="${field}"]`);
                           const savedValue = data.entradas[date][field];
                           if (typeof savedValue === 'boolean') {
                               checkbox.checked = savedValue;
                           }
                           // Não redefine o checkbox de feriado, pois ele já foi setado pela API
                           else if (field !== 'feriado') {
                               checkbox.checked = (field === 'intervalo');
                           }
                        }
                    }
                });
            }
            currentMonthData = data.resultados || {};
            updateMonthResults(currentMonthData);
        } else {
            // Se não houver dados salvos, limpa os resultados do mês
            currentMonthData = {};
            updateMonthResults();
        }
        
        countWorkDays();
        updateGeneralResults();
    };
    const clearUI = () => {
        ui.daysTableBody.querySelectorAll('input[type="text"]').forEach(i => i.value = '');
        ui.daysTableBody.querySelectorAll('input[type="checkbox"]').forEach(c => {
            c.checked = c.dataset.field === 'intervalo';
        });
        updateMonthResults();
    };
    const handleClearMonth = () => {
        if(confirm("Deseja realmente limpar os dados do mês atual?")){
            const year = parseInt(ui.yearSelect.value);
            const month = parseInt(ui.monthSelect.value) + 1;
            DataManager.deleteMonthData(year, month);
            currentMonthData = {};
            // Recarrega a tabela para resetar os feriados e limpar os campos
            generateTable();
        }
    };
    const handleDeleteAll = () => {
        if(confirm("ATENÇÃO! ISSO APAGARÁ TODOS OS DADOS SALVOS NO NAVEGADOR. Deseja continuar?")){
            DataManager.deleteAllData();
            currentMonthData = {};
            // Recarrega a tabela para um estado limpo
            generateTable();
        }
    };
    const handleExport = (type) => {
        if (!currentMonthData || !currentMonthData.log_diario || currentMonthData.log_diario.length === 0) {
            alert("Preencha e calcule os dados do mês antes de gerar um relatório.");
            return;
        }
        const nome = ui.employeeName.value || "Funcionario";
        const salario = parseFloat(ui.grossSalary.value);
        const ano = ui.yearSelect.value;
        const mes = String(parseInt(ui.monthSelect.value) + 1).padStart(2, '0');
        if(type === 'pdf') {
            ReportGenerator.generatePdf(nome, salario, mes, ano, currentMonthData);
        } else if (type === 'excel') {
            ReportGenerator.generateExcel(nome, salario, mes, ano, currentMonthData);
        }
    };
    const debounce = (func, delay) => {
        let timeoutId;
        return (...args) => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => {
                func.apply(this, args);
            }, delay);
        };
    };
    
    // --- Inicialização ---
    const init = () => {
        populateSelectors();
        generateTable();
        
        const debouncedCalculate = debounce(handleCalculate, 500);

        // Event Listeners
        ui.daysTableBody.addEventListener('input', (e) => {
            if (e.target.classList.contains('time-input')) {
                let value = e.target.value.replace(/\D/g, '');
                if (value.length > 2) {
                    value = value.substring(0, 2) + ':' + value.substring(2, 4);
                }
                e.target.value = value;
            }
            debouncedCalculate();
        });
        ui.daysTableBody.addEventListener('change', (e) => {
            if (e.target.type === 'checkbox') debouncedCalculate();
        });
        ui.grossSalary.addEventListener('input', debouncedCalculate);
        ui.employeeName.addEventListener('input', debounce(saveMonth, 500)); 
        ui.monthSelect.addEventListener('change', generateTable);
        ui.yearSelect.addEventListener('change', generateTable);
        
        ui.summaryBtn.addEventListener('click', () => showSummaryPopup(false));
        ui.fullSummaryBtn.addEventListener('click', () => showSummaryPopup(true));
        ui.pdfBtn.addEventListener('click', () => handleExport('pdf'));
        ui.excelBtn.addEventListener('click', () => handleExport('excel'));
        ui.clearMonthBtn.addEventListener('click', handleClearMonth);
        ui.deleteAllBtn.addEventListener('click', handleDeleteAll);

        ui.modalCloseBtn.addEventListener('click', hideSummaryPopup);
        ui.summaryModal.addEventListener('click', (e) => {
            if (e.target === ui.summaryModal) hideSummaryPopup();
        });
        ui.copySummaryBtn.addEventListener('click', copySummaryToClipboard);
    };

    init();
    // Registar o Service Worker
    if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').then(registration => {
        console.log('Service Worker registado com sucesso:', registration.scope);
        }).catch(error => {
        console.log('Falha ao registar o Service Worker:', error);
        });
    });
    }
});
