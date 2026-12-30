        // --- GLOBAL STATE ---
        let appData = {
            tongDauVao: 200000000,
            fixedCosts: [
                { id: generateId(), name: 'Tiền điện', amount: 1500000, isCum: false, type: '-' },
                { id: generateId(), name: 'Lương thưởng', amount: 10000000, isCum: false, type: '+' }
            ],
            tkData: [],
            soData: {},
            manualDeficit: {},

            autoRowSettings: {},
            soSplits: {},
            manualNav: {},
            manualThieuDau: {},
            summaryNote: { text: '', remain: 0 },

            // --- BẢN UPDATE ---
            tkAccounts: [],
            transferred: { so: {}, tkPlan: {} },
            isMergingTk: false,
            mergeSelections: {},
            historicalSoInterest: {}
        };

        let soTabCounter = 0;
        let activeTabId = null;
        let activeSoTabs = [];

        // Split Modal State
        let currentSplitTabId = null;
        let currentSplitPreviewAmount = 0;
        let currentSplitDataTemp = [];
        let lastCalculatedThieuDau = {};
        let fixedCostsDirty = true;
        const soTableDirty = Object.create(null);

        const VN_NUMBER_FORMATTER = new Intl.NumberFormat('vi-VN');
        const VN_DATE_FORMATTER = new Intl.DateTimeFormat('vi-VN');

        // --- UTILITIES ---
        function generateId() { return Math.random().toString(36).substr(2, 9); }

        function formatNumber(num) {
            if (!num && num !== 0) return '';
            return VN_NUMBER_FORMATTER.format(Math.round(num));
        }

        function parseFormattedNumber(str) {
            if (!str) return 0;
            const cleanStr = String(str).replace(/\./g, '').replace(/,/g, '.');
            return parseFloat(cleanStr) || 0;
        }

        function getMonthStr(date) {
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
        }

        function getDateStr(date) {
            return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
        }

        function formatDisplayMonth(monthStr) {
            const [y, m] = monthStr.split('-');
            return `Tháng ${parseInt(m)}/${y}`;
        }

        function normalizeIsoDate(dateVal) {
            if (!dateVal) return '';
            if (dateVal.length === 7) return `${dateVal}-01`;
            return dateVal;
        }

        function formatDisplayDate(isoStr) {
            const normalized = normalizeIsoDate(isoStr);
            const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
            if (!match) return normalized;
            return `${match[3]}/${match[2]}/${match[1]}`;
        }

        function parseDisplayDateToIso(displayStr) {
            const trimmed = String(displayStr || '').trim();
            if (!trimmed) return '';
            const match = /^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/.exec(trimmed);
            if (!match) return null;

            const day = parseInt(match[1], 10);
            const month = parseInt(match[2], 10);
            const year = parseInt(match[3], 10);
            if (month < 1 || month > 12 || day < 1 || day > 31) return null;

            const d = new Date(Date.UTC(year, month - 1, day));
            if (d.getUTCFullYear() !== year || d.getUTCMonth() !== month - 1 || d.getUTCDate() !== day) {
                return null;
            }
            return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }

        function commitTkDateChange(targetType, rowId, isoValue) {
            if (targetType === 'plan') {
                updateTkRow(rowId, 'monthStr', isoValue);
            } else if (targetType === 'account') {
                updateTkAccountRow(rowId, 'start', isoValue);
            }
        }

        function handleTkDateTextChange(inputEl, targetType, rowId) {
            const parsedIso = parseDisplayDateToIso(inputEl.value);
            if (parsedIso === null) {
                inputEl.value = formatDisplayDate(inputEl.dataset.iso || '');
                return;
            }
            commitTkDateChange(targetType, rowId, parsedIso);
        }

        function handleTkDateNativeChange(targetType, rowId, isoValue) {
            commitTkDateChange(targetType, rowId, isoValue || '');
        }

        function openTkNativeDatePicker(inputEl) {
            if (inputEl && !inputEl.disabled && typeof inputEl.showPicker === 'function') {
                try {
                    inputEl.showPicker();
                } catch (err) {
                    // Ignore when browser already handles native indicator click
                }
            }
        }

        function syncSoDateText(tabId, field) {
            const nativeEl = document.getElementById(`${field}_date_${tabId}`);
            const textEl = document.getElementById(`${field}_date_text_${tabId}`);
            if (!nativeEl || !textEl) return;
            textEl.value = formatDisplayDate(nativeEl.value);
        }

        function setSoDateValue(tabId, field, isoValue) {
            const nativeEl = document.getElementById(`${field}_date_${tabId}`);
            if (!nativeEl) return;
            nativeEl.value = isoValue || '';
            syncSoDateText(tabId, field);
        }

        function commitSoDateChange(tabId, field) {
            if (field === 'start') handleSoStartDateChange(tabId);
            else handleSoChange(tabId);
        }

        function handleSoDateTextChange(inputEl, tabId, field) {
            const parsedIso = parseDisplayDateToIso(inputEl.value);
            if (parsedIso === null) {
                syncSoDateText(tabId, field);
                return;
            }
            setSoDateValue(tabId, field, parsedIso);
            commitSoDateChange(tabId, field);
        }

        function handleSoDateNativeChange(tabId, field) {
            syncSoDateText(tabId, field);
            commitSoDateChange(tabId, field);
        }

        function buildTkDateInputHtml(isoValue, targetType, rowId, isDisabled = false) {
            const safeIso = normalizeIsoDate(isoValue);
            const displayVal = formatDisplayDate(safeIso);
            const disabledAttr = isDisabled ? 'disabled' : '';
            return `
                <div class="tk-date-box${isDisabled ? ' is-disabled' : ''}">
                    <input type="text" class="user-input text-center-input tk-date-text"
                        value="${displayVal}" placeholder="dd/mm/yyyy" maxlength="10"
                        inputmode="numeric" autocomplete="off" autocorrect="off" autocapitalize="none" spellcheck="false"
                        data-iso="${safeIso}"
                        onfocus="this.select()"
                        onchange="handleTkDateTextChange(this, '${targetType}', '${rowId}')"
                        ${disabledAttr}>
                    <div class="tk-date-picker-wrap" title="Chọn ngày từ lịch">
                        <span class="tk-date-icon" aria-hidden="true">📅</span>
                        <input type="date" class="tk-date-native" value="${safeIso}"
                            aria-label="Chọn ngày"
                            onclick="openTkNativeDatePicker(this)"
                            onchange="handleTkDateNativeChange('${targetType}', '${rowId}', this.value)"
                            ${disabledAttr}>
                    </div>
                </div>
            `;
        }
        function scrollToRow(rowId) {
            setTimeout(() => {
                const el = document.getElementById(rowId);
                if (el) {
                    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    // Reset animation để có thể nhấp nháy nhiều lần
                    el.classList.remove('flash-highlight');
                    void el.offsetWidth; // Trigger reflow
                    el.classList.add('flash-highlight');
                }
            }, 100); // Đợi 100ms để DOM kịp render xong
        }

        // --- TAB MANAGEMENT ---
        function switchTab(tabId) {
            activeTabId = tabId;
            const contents = document.getElementsByClassName("tab-content");
            for (let i = 0; i < contents.length; i++) contents[i].style.display = "none";

            const links = document.querySelectorAll("#tab_scroll_container button, #tab_static_controls button");
            links.forEach(btn => btn.classList.remove("active"));

            if (tabId === 'summary') {
                document.getElementById('summary_tab_content').style.display = "block";
                document.getElementById("btn_tab_summary").classList.add("active");
                renderFixedCostsSection();
                renderSummary();
            } else if (tabId === 'tk') {
                document.getElementById('tk_tab_content').style.display = "block";
                document.getElementById("btn_tab_tk").classList.add("active");
                renderTkTab();
            } else {
                document.getElementById(`content_${tabId}`).style.display = "block";
                if (soTableDirty[tabId]) {
                    renderSoTable(tabId);
                }
                const btn = document.getElementById(`btn_${tabId}`);
                if (btn) { btn.classList.add("active"); btn.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest', container: 'nearest' }); }
            }
        }

        function toggleSection(sectionId, btn) {
            const sec = document.getElementById(sectionId);
            if (sec.style.display === 'none') {
                sec.style.display = 'block';
                btn.innerText = '👁️ Ẩn';
                if (sectionId === 'fixed_costs_section' && fixedCostsDirty) {
                    renderFixedCostsSection(true);
                }
            } else {
                sec.style.display = 'none';
                btn.innerText = '👁️ Hiện';
            }
        }

        // --- SỔ TAB LOGIC ---
        function addNewSoTab(restoreId = null, restoreData = null, options = {}) {
            const { skipSwitch = false, skipRender = false, deferTableRender = false } = options;
            soTabCounter++;
            const tabId = restoreId || 'tab_so_' + soTabCounter;
            if (!restoreId) {
                appData.soData[tabId] = {
                    name: `Sổ ${soTabCounter}`, capital: 100000000, term: 12, rate: 8.5, start: '', end: '', note: '',
                    isTaiTuc: false, isFixedCost: true
                };
            }
            activeSoTabs.push(tabId);

            const btn = document.createElement("button");
            btn.innerHTML = `${appData.soData[tabId].name} <span class="close-tab-span" onclick="closeSoTab(event, '${tabId}')">×</span>`;
            btn.id = `btn_${tabId}`;
            btn.onclick = function () { switchTab(tabId); };
            document.getElementById("tab_scroll_container").appendChild(btn);

            const template = document.getElementById("so-template").innerHTML;
            const container = document.getElementById("so_container");
            const newDiv = document.createElement("div");
            newDiv.innerHTML = template.replace(/{{TAB_ID}}/g, tabId).replace(/{{TAB_NUM}}/g, soTabCounter);
            container.appendChild(newDiv);

            if (restoreData) {
                document.getElementById(`name_${tabId}`).value = restoreData.name || '';
                document.getElementById(`capital_${tabId}`).value = formatNumber(restoreData.capital);
                document.getElementById(`term_${tabId}`).value = restoreData.term !== undefined ? restoreData.term : 12;
                document.getElementById(`rate_${tabId}`).value = restoreData.rate || 0;
                setSoDateValue(tabId, 'start', restoreData.start || '');
                setSoDateValue(tabId, 'end', restoreData.end || '');
                document.getElementById(`note_${tabId}`).value = restoreData.note || '';

                // Tương thích ngược
                if (restoreData.isTaiTuc !== undefined) document.getElementById(`taituc_${tabId}`).checked = restoreData.isTaiTuc;
                if (restoreData.isFixedCost !== undefined) document.getElementById(`fixedcost_${tabId}`).checked = restoreData.isFixedCost;
            }

            if (!skipRender) {
                handleTaiTucChange(tabId, true); // Gọi để cập nhật UI Checkbox
                if (deferTableRender) {
                    const capEl = document.getElementById(`capital_${tabId}`);
                    const cap = parseFormattedNumber(capEl.value);
                    capEl.value = formatNumber(cap);
                    appData.soData[tabId].capital = cap;
                    appData.soData[tabId].term = parseInt(document.getElementById(`term_${tabId}`).value) || 0;
                    appData.soData[tabId].rate = parseFloat(document.getElementById(`rate_${tabId}`).value) || 0;
                    appData.soData[tabId].start = document.getElementById(`start_date_${tabId}`).value;
                    appData.soData[tabId].end = document.getElementById(`end_date_${tabId}`).value;
                    appData.soData[tabId].note = document.getElementById(`note_${tabId}`).value;
                    soTableDirty[tabId] = true;
                } else {
                    handleSoChange(tabId);
                }
            }
            if (!skipSwitch) {
                switchTab(tabId);
            }
            return tabId;
        }

        function handleTaiTucChange(tabId, skipRender = false) {
            const isTaiTuc = document.getElementById(`taituc_${tabId}`).checked;
            appData.soData[tabId].isTaiTuc = isTaiTuc;

            const fixedCostCb = document.getElementById(`fixedcost_${tabId}`);
            if (isTaiTuc) {
                fixedCostCb.checked = false;
                fixedCostCb.disabled = true;
                appData.soData[tabId].isFixedCost = false;
            } else {
                fixedCostCb.disabled = false;
            }
            if (!skipRender) handleSoChange(tabId);
        }

        function handleFixedCostChange(tabId) {
            appData.soData[tabId].isFixedCost = document.getElementById(`fixedcost_${tabId}`).checked;
            if (activeTabId === 'summary') {
                renderFixedCostsSection(); renderSummary();
            }
        }

        function closeSoTab(event, tabId) {
            event.stopPropagation();
            if (!confirm("Đại ca có chắc muốn xóa Sổ này không? Mọi dữ liệu lãi suất sẽ bị mất khỏi Bảng Tổng Kết.")) return;

            document.getElementById(`btn_${tabId}`).remove();
            document.getElementById(`content_${tabId}`).remove();
            activeSoTabs = activeSoTabs.filter(id => id !== tabId);
            delete soTableDirty[tabId];
            delete appData.soData[tabId];
            delete appData.soSplits[tabId];
            delete appData.autoRowSettings[`so_${tabId}`];

            if (activeTabId === tabId) {
                if (activeSoTabs.length > 0) switchTab(activeSoTabs[activeSoTabs.length - 1]);
                else switchTab('summary');
            } else {
                if (activeTabId === 'summary') {
                    renderFixedCostsSection();
                    renderSummary();
                } else {
                    fixedCostsDirty = true;
                }
            }
        }

        function duplicateSoTab(sourceTabId) {
            const newTabId = addNewSoTab(null, null, { skipSwitch: true, skipRender: true });
            const src = appData.soData[sourceTabId];
            appData.soData[newTabId] = { ...src, name: src.name + ' (Copy)' };

            if (appData.soSplits[sourceTabId]) {
                appData.soSplits[newTabId] = JSON.parse(JSON.stringify(appData.soSplits[sourceTabId]));
            }
            if (appData.autoRowSettings[`so_${sourceTabId}`]) {
                appData.autoRowSettings[`so_${newTabId}`] = JSON.parse(JSON.stringify(appData.autoRowSettings[`so_${sourceTabId}`]));
            }

            document.getElementById(`name_${newTabId}`).value = appData.soData[newTabId].name;
            document.getElementById(`capital_${newTabId}`).value = formatNumber(src.capital);
            document.getElementById(`term_${newTabId}`).value = src.term;
            document.getElementById(`rate_${newTabId}`).value = src.rate;
            setSoDateValue(newTabId, 'start', src.start);
            setSoDateValue(newTabId, 'end', src.end);
            document.getElementById(`note_${newTabId}`).value = src.note;

            updateTabTitle(document.getElementById(`name_${newTabId}`), newTabId);
            document.getElementById(`taituc_${newTabId}`).checked = src.isTaiTuc || false;
            document.getElementById(`fixedcost_${newTabId}`).checked = src.isFixedCost !== false; // mặc định true
            handleTaiTucChange(newTabId, true);
            handleSoChange(newTabId);
            switchTab(newTabId);
        }

        function updateTabTitle(input, tabId) {
            const btn = document.getElementById(`btn_${tabId}`);
            if (btn) {
                if (btn.firstChild && btn.firstChild.nodeType === Node.TEXT_NODE) {
                    btn.firstChild.nodeValue = `${input.value} `;
                } else {
                    btn.innerHTML = `${input.value} <span class="close-tab-span" onclick="closeSoTab(event, '${tabId}')">×</span>`;
                }
            }
            appData.soData[tabId].name = input.value;
            if (typeof scheduleTabScrollUI === 'function') scheduleTabScrollUI();
            fixedCostsDirty = true;
            if (activeTabId === 'summary') {
                renderFixedCostsSection(); renderSummary();
            }
        }

        function handleSoTermChange(tabId) {
            autoCalcEndDate(tabId);
            handleSoChange(tabId);
        }

        function handleSoStartDateChange(tabId) {
            autoCalcEndDate(tabId);
            handleSoChange(tabId);
        }

        function autoCalcEndDate(tabId) {
            const termStr = document.getElementById(`term_${tabId}`).value;
            const startStr = document.getElementById(`start_date_${tabId}`).value;

            if (termStr && startStr) {
                const term = parseInt(termStr);
                const startD = new Date(startStr);
                if (!isNaN(startD) && !isNaN(term)) {
                    const endD = new Date(startStr);
                    endD.setUTCMonth(endD.getUTCMonth() + term);

                    const y = endD.getUTCFullYear();
                    const m = String(endD.getUTCMonth() + 1).padStart(2, '0');
                    const d = String(endD.getUTCDate()).padStart(2, '0');
                    setSoDateValue(tabId, 'end', `${y}-${m}-${d}`);
                }
            }
        }

        function handleSoChange(tabId) {
            const capStr = document.getElementById(`capital_${tabId}`).value;
            const cap = parseFormattedNumber(capStr);
            document.getElementById(`capital_${tabId}`).value = formatNumber(cap);

            const term = parseInt(document.getElementById(`term_${tabId}`).value) || 0;
            const rate = parseFloat(document.getElementById(`rate_${tabId}`).value) || 0;
            const start = document.getElementById(`start_date_${tabId}`).value;
            const end = document.getElementById(`end_date_${tabId}`).value;
            const note = document.getElementById(`note_${tabId}`).value;

            appData.soData[tabId].capital = cap;
            appData.soData[tabId].term = term;
            appData.soData[tabId].rate = rate;
            appData.soData[tabId].start = start;
            appData.soData[tabId].end = end;
            appData.soData[tabId].note = note;

            renderSoTable(tabId);

            if (activeTabId === 'summary') {
                renderFixedCostsSection(); renderSummary();
            }
        }

        function getSoMilestones(tabId) {
            const data = appData.soData[tabId];
            if (!data.start || !data.end || data.capital <= 0 || data.rate <= 0) return [];

            const startD = new Date(data.start);
            const endD = new Date(data.end);
            if (startD >= endD) return [];

            let milestones = [];
            let currentM = new Date(data.start);
            let previousM = new Date(data.start);
            let currentCapital = data.capital;

            // Bước 1: Tính toán
            while (true) {
                currentM.setUTCMonth(currentM.getUTCMonth() + 1);
                let actualM = new Date(currentM);
                if (actualM > endD) actualM = new Date(endD);

                const diffTime = actualM - previousM;
                const days = Math.round(diffTime / (1000 * 60 * 60 * 24));

                if (days > 0) {
                    const interest = (currentCapital * (data.rate / 100) / 365) * days;
                    let roundedInt = 0;

                    if (data.isTaiTuc) {
                        // Nếu tái tục: KHÔNG LÀM TRÒN CHẴN NGÀN NỮA, CHỈ LÀM TRÒN SỐ THỰC VND
                        roundedInt = Math.round(interest);
                    } else {
                        roundedInt = Math.round(interest / 1000) * 1000;
                    }

                    milestones.push({
                        date: new Date(actualM),
                        monthStr: `${actualM.getUTCFullYear()}-${String(actualM.getUTCMonth() + 1).padStart(2, '0')}`,
                        days: days,
                        capitalForMonth: currentCapital,
                        interest: interest,
                        roundedInterest: roundedInt
                    });

                    if (data.isTaiTuc) {
                        currentCapital += roundedInt; // Cộng gốc + lãi để tính tháng tiếp
                    }
                }
                previousM = new Date(actualM);
                if (actualM.getTime() === endD.getTime()) break;
            }

            // Bước 2: Bù trừ làm tròn (Chỉ áp dụng khi KHÔNG tái tục)
            if (!data.isTaiTuc && milestones.length > 0) {
                let totalRawInterest = 0;
                let totalRoundedInterest = 0;
                let minInterestIndex = 0;
                let minInterestValue = Infinity;

                milestones.forEach((m, idx) => {
                    totalRawInterest += m.interest;
                    totalRoundedInterest += m.roundedInterest;

                    if (m.roundedInterest < minInterestValue) {
                        minInterestValue = m.roundedInterest;
                        minInterestIndex = idx;
                    }
                });

                let diff = Math.round(totalRawInterest) - totalRoundedInterest;
                if (diff !== 0) {
                    milestones[minInterestIndex].roundedInterest += diff;
                }
            }

            return milestones;
        }

        function renderSoTable(tabId) {
            soTableDirty[tabId] = false;
            const tbody = document.getElementById(`lai_thang_${tabId}`);

            const thTransfer = document.getElementById(`th_transfer_${tabId}`);
            const isTaiTuc = appData.soData[tabId].isTaiTuc;

            if (thTransfer) {
                thTransfer.innerText = isTaiTuc ? "Vốn" : "TRANSFER";
            }

            let milestones = getSoMilestones(tabId);
            if (milestones.length === 0) {
                tbody.innerHTML = '<tr><td colspan="4" class="text-center" style="color:#999;">Vui lòng nhập đủ Vốn, Lãi suất, Ngày Bắt đầu và Ngày Kết thúc hợp lệ.</td></tr>';
                return;
            }

            if (!appData.transferred.so[tabId]) appData.transferred.so[tabId] = {};
            const currentMonthStr = getMonthStr(new Date()); // Lấy tháng hiện tại
            const rowsHtml = [];

            milestones.forEach((m) => {
                let rowClass = '';
                let firstColHtml = '';
                if (isTaiTuc) {
                    // Nếu là tái tục: Tự động highlight tháng cũ & hiện tại
                    if (m.monthStr <= currentMonthStr) {
                        rowClass = ' class="row-transferred"';
                    }
                    firstColHtml = `<td class="text-center" style="color: #1565c0; font-weight: bold;">${formatNumber(m.capitalForMonth)}</td>`;
                } else {
                    const isChecked = appData.transferred.so[tabId][m.monthStr] ? 'checked' : '';
                    if (isChecked) rowClass = ' class="row-transferred"';
                    firstColHtml = `<td class="text-center"><input type="checkbox" class="chk-box" ${isChecked} onchange="toggleTransferSo('${tabId}', '${m.monthStr}', this.checked, this)"></td>`;
                }

                rowsHtml.push(`<tr${rowClass}>
                    ${firstColHtml}
                    <td class="text-center font-bold">${formatDisplayMonth(m.monthStr)}</td>
                    <td class="text-center" style="color: red; font-weight: bold;">${formatNumber(m.roundedInterest)}</td>
                    <td class="text-center">${m.days}</td>
                </tr>`);
            });

            tbody.innerHTML = rowsHtml.join('');
        }

        function toggleTransferSo(tabId, monthStr, isChecked, checkboxEl = null) {
            if (!appData.transferred.so[tabId]) appData.transferred.so[tabId] = {};
            appData.transferred.so[tabId][monthStr] = isChecked;
            if (checkboxEl) {
                const tr = checkboxEl.closest('tr');
                if (tr) {
                    tr.classList.toggle('row-transferred', isChecked);
                    return;
                }
            }
            renderSoTable(tabId);
        }

        function calculateSoInterestForMonth(tabId, monthStr) {
            const milestones = getSoMilestones(tabId);
            let totalInterest = 0;
            milestones.forEach(m => {
                if (m.monthStr === monthStr) totalInterest += m.roundedInterest;
            });

            // Nếu sổ đã thay đổi thông số làm mất lãi tháng cũ -> Tự động móc Lịch sử ra bù vào
            const currentMonthStr = getMonthStr(new Date());
            if (totalInterest === 0 && monthStr <= currentMonthStr) {
                if (appData.historicalSoInterest && appData.historicalSoInterest[tabId] && appData.historicalSoInterest[tabId][monthStr]) {
                    return appData.historicalSoInterest[tabId][monthStr];
                }
            }

            return totalInterest;
        }

        // --- TK TAB LOGIC ---
        function renderTkTab() {
            // Render section Kế Hoạch
            const tbody = document.getElementById('tk_table_body');

            if (appData.tkData.length === 0) {
                appData.tkData.push({ id: generateId(), monthStr: getDateStr(new Date()), target: 0, term: '' });
            }

            // Sắp xếp theo ngày tăng dần
            appData.tkData.sort((a, b) => a.monthStr.localeCompare(b.monthStr));

            const rowsHtml = [];
            appData.tkData.forEach((row) => {
                const isChecked = appData.transferred.tkPlan[row.id] ? 'checked' : '';
                const rowClass = isChecked ? ' class="row-transferred"' : '';
                const dateVal = normalizeIsoDate(row.monthStr);

                rowsHtml.push(`<tr id="row_tk_plan_${row.id}"${rowClass}>
                    <td class="text-center"><input type="checkbox" class="chk-box" ${isChecked} onchange="toggleTransferTkPlan('${row.id}', this.checked)"></td>
                    <td>${buildTkDateInputHtml(dateVal, 'plan', row.id, false)}</td>
                    <td><input type="text" class="user-input text-center" value="${formatNumber(row.target)}" onfocus="this.select()" onchange="updateTkRow('${row.id}', 'target', this.value)"></td>
                    <td><input type="number" class="user-input text-center-input" value="${row.term}" placeholder="Nhập kỳ hạn..." onchange="updateTkRow('${row.id}', 'term', this.value)"></td>
                    <td class="text-center">
                        <button class="action-btn" onclick="removeTkRow('${row.id}')">Xóa</button>
                    </td>
                </tr>`);
            });
            tbody.innerHTML = rowsHtml.join('');

            // Gọi render luôn cho section Quản lý TK
            renderTkAccounts();
        }

        function toggleTransferTkPlan(id, isChecked) {
            appData.transferred.tkPlan[id] = isChecked;
            let newAccId = null;

            // Tự động tạo dòng ở Quản lý TK khi check Transfer
            if (isChecked) {
                const plan = appData.tkData.find(r => r.id === id);
                if (plan) {
                    let defaultTerm = parseInt(plan.term) || 12;
                    let dateVal = plan.monthStr;
                    if (dateVal && dateVal.length === 7) dateVal += '-01'; // Tương thích data cũ

                    newAccId = generateId(); // Lưu lại ID mới sinh
                    appData.tkAccounts.push({
                        id: newAccId,
                        capital: plan.target || 0,
                        rate: 0,
                        start: dateVal,
                        term: defaultTerm,
                        end: '',
                        interestType: TK_INTEREST_TYPES.CUOI_KY,
                        isLaiThang: false,
                        note: 'Transfer từ Kế Hoạch'
                    });
                }
            }

            renderTkTab(); // Nó tự động gọi renderTkAccounts bên trong

            // Cuộn đến dòng mới vừa sinh ra ở bảng dưới
            if (isChecked && newAccId) {
                scrollToRow(`row_tk_acc_${newAccId}`);
            }
        }

        // --- QUẢN LÝ TÀI KHOẢN (TK) ---
        const TK_SUMMARY_MOBILE_QUERY = '(max-width: 768px), (pointer: coarse) and (max-width: 960px)';
        const TK_SUMMARY_BASE_FONT_PX = 14;
        const TK_SUMMARY_MIN_FONT_PX = 7;
        let tkSummaryObserverInitialized = false;
        let lastSummaryClientWidth = -1;
        let lastSummaryMobileMatch = null;

        function fitTkSummaryFontSize(force = false) {
            const summary = document.getElementById('tk_acc_summary');
            if (!summary) return;

            const isPortraitMobile = window.matchMedia(TK_SUMMARY_MOBILE_QUERY).matches;
            const currentClientWidth = summary.clientWidth;

            if (!isPortraitMobile) {
                summary.style.removeProperty('font-size');
                lastSummaryClientWidth = currentClientWidth;
                lastSummaryMobileMatch = false;
                return;
            }

            if (currentClientWidth <= 0) return;
            if (!force && currentClientWidth === lastSummaryClientWidth && lastSummaryMobileMatch === true) {
                return;
            }

            const items = Array.from(summary.querySelectorAll('.tk-summary-item'));
            if (items.length === 0) return;

            const style = window.getComputedStyle(summary);
            const paddingX = parseFloat(style.paddingLeft || '0') + parseFloat(style.paddingRight || '0');
            const availableWidth = currentClientWidth - paddingX - 1;
            if (availableWidth <= 0) return;

            summary.style.fontSize = `${TK_SUMMARY_BASE_FONT_PX}px`;

            const measureMaxWidth = () => items.reduce((maxW, item) => {
                const w = Math.max(item.scrollWidth, item.getBoundingClientRect().width);
                return w > maxW ? w : maxW;
            }, 0);

            const maxLineWidth = measureMaxWidth();

            if (maxLineWidth > availableWidth) {
                let targetPx = Math.max(
                    TK_SUMMARY_MIN_FONT_PX,
                    Math.floor((availableWidth / maxLineWidth) * TK_SUMMARY_BASE_FONT_PX * 10) / 10
                );
                summary.style.fontSize = `${targetPx}px`;

                let guard = 0;
                while (guard < 3 && targetPx > TK_SUMMARY_MIN_FONT_PX) {
                    const currentMaxW = measureMaxWidth();
                    if (currentMaxW <= availableWidth + 0.5) break;
                    const scaled = Math.floor((availableWidth / currentMaxW) * targetPx * 10) / 10;
                    targetPx = Math.max(TK_SUMMARY_MIN_FONT_PX, Math.min(scaled, Math.round((targetPx - 0.2) * 10) / 10));
                    summary.style.fontSize = `${targetPx}px`;
                    guard++;
                }
            } else {
                summary.style.removeProperty('font-size');
            }

            lastSummaryClientWidth = currentClientWidth;
            lastSummaryMobileMatch = true;
        }

        function initTkSummaryObserver() {
            if (tkSummaryObserverInitialized) return;
            const summary = document.getElementById('tk_acc_summary');
            if (!summary) return;
            tkSummaryObserverInitialized = true;

            if (typeof ResizeObserver !== 'undefined') {
                let tkSummaryRafId = 0;
                const observer = new ResizeObserver(() => {
                    if (tkSummaryRafId) cancelAnimationFrame(tkSummaryRafId);
                    tkSummaryRafId = requestAnimationFrame(() => {
                        tkSummaryRafId = 0;
                        fitTkSummaryFontSize(false);
                    });
                });
                observer.observe(summary);
            } else {
                window.addEventListener('resize', () => fitTkSummaryFontSize(false));
            }
        }

        const TK_INTEREST_TYPES = {
            CUOI_KY: 'cuoi_ky',
            DAU_KY: 'dau_ky',
            THANG: 'thang'
        };

        function normalizeTkInterestType(value) {
            if (value === TK_INTEREST_TYPES.DAU_KY || value === TK_INTEREST_TYPES.THANG || value === TK_INTEREST_TYPES.CUOI_KY) {
                return value;
            }
            return TK_INTEREST_TYPES.CUOI_KY;
        }

        function getTkInterestType(acc) {
            if (acc) {
                if (acc.interestType === TK_INTEREST_TYPES.DAU_KY || acc.interestType === TK_INTEREST_TYPES.THANG || acc.interestType === TK_INTEREST_TYPES.CUOI_KY) {
                    return acc.interestType;
                }
                if (acc.isLaiThang === true) {
                    return TK_INTEREST_TYPES.THANG;
                }
            }
            return TK_INTEREST_TYPES.CUOI_KY;
        }

        function renderTkAccounts() {
            const tbody = document.getElementById('tk_accounts_body');

            let tongVon = 0;
            let tongLai = 0;
            const today = new Date();
            today.setHours(0, 0, 0, 0);

            // Tự động tính "KẾT THÚC" và sắp xếp theo ngày kết thúc tăng dần (parse Date 1 lần/dòng)
            const entries = appData.tkAccounts.map(acc => {
                let sortValue = Infinity; // Mặc định đẩy xuống cuối nếu không có ngày kết thúc
                let startD = null;
                let actualEndD = null;
                let isExpired = false;

                if (acc.start) {
                    const parsedStart = new Date(acc.start);
                    if (!isNaN(parsedStart)) {
                        startD = parsedStart;
                        if (acc.term) {
                            const endD = new Date(startD);
                            endD.setUTCMonth(endD.getUTCMonth() + parseInt(acc.term));
                            acc.end = VN_DATE_FORMATTER.format(endD); // Giữ nguyên định dạng giao diện
                            sortValue = endD.getTime(); // Timestamp chuẩn để sort
                            endD.setHours(0, 0, 0, 0);
                            actualEndD = endD;
                            if (today >= actualEndD) {
                                isExpired = true;
                            }
                        } else if (acc.capital > 0 && acc.rate > 0) {
                            const endD = new Date(startD);
                            endD.setUTCMonth(endD.getUTCMonth() + parseInt(acc.term));
                            endD.setHours(0, 0, 0, 0);
                            actualEndD = endD;
                        }
                    }
                }
                return { acc, sortValue, startD, actualEndD, isExpired };
            });

            // Sắp xếp chuẩn xác thông qua số timestamp tăng dần
            entries.sort((a, b) => a.sortValue - b.sortValue);
            appData.tkAccounts = entries.map(e => e.acc);

            const isMerging = appData.isMergingTk;
            const disabledAttr = isMerging ? 'disabled' : '';
            const rowsHtml = [];

            entries.forEach(({ acc, startD, actualEndD, isExpired }) => {
                tongVon += acc.capital;

                const interestType = getTkInterestType(acc);

                let laiTamTinh = 0;
                if (interestType === TK_INTEREST_TYPES.DAU_KY) {
                    if (startD && actualEndD && !isNaN(actualEndD.getTime()) && acc.capital > 0 && acc.rate > 0) {
                        const diffTime = actualEndD - startD;
                        const days = Math.floor(diffTime / (1000 * 60 * 60 * 24) + 1);
                        if (days > 0) {
                            laiTamTinh = (acc.capital * (acc.rate / 100) / 365) * days;
                        }
                    }
                } else if (startD && acc.capital > 0 && acc.rate > 0 && today > startD) {
                    let calcDate = today;
                    // Nếu ngày hiện tại lớn hơn hoặc bằng ngày kết thúc -> Ngưng tính lãi
                    if (actualEndD && today >= actualEndD) {
                        calcDate = actualEndD;
                    }
                    const diffTime = calcDate - startD;
                    const days = Math.floor(diffTime / (1000 * 60 * 60 * 24) + 1);
                    laiTamTinh = (acc.capital * (acc.rate / 100) / 365) * days;
                }

                // Chỉ cộng dồn vào TỔNG LÃI nếu là loại Cuối kỳ
                if (interestType === TK_INTEREST_TYPES.CUOI_KY) {
                    tongLai += laiTamTinh;
                }

                let rowAttrs = `id="row_tk_acc_${acc.id}" data-expired="${isExpired ? '1' : '0'}"`;
                if (isMerging && appData.mergeSelections[acc.id]) {
                    rowAttrs += ' style="background-color: #fff9c4;"'; // Highlight dòng được chọn để merge
                } else if (isExpired) {
                    rowAttrs += ' class="row-expired"'; // Highlight dòng Đáo Hạn
                }

                let mergeColHtml = '';
                if (isMerging) {
                    const checked = appData.mergeSelections[acc.id] ? 'checked' : '';
                    mergeColHtml = `<td class="text-center"><input type="checkbox" class="chk-box" ${checked} onchange="toggleMergeSelect('${acc.id}', this.checked, this)"></td>`;
                }

                rowsHtml.push(`<tr ${rowAttrs}>
                    ${mergeColHtml}
                    <td><input type="text" class="user-input text-center" value="${formatNumber(acc.capital)}" onfocus="this.select()" onchange="updateTkAccountRow('${acc.id}', 'capital', this.value)" ${disabledAttr}></td>
                    <td><input type="number" step="0.1" class="user-input text-center-input" value="${acc.rate}" onchange="updateTkAccountRow('${acc.id}', 'rate', this.value)" ${disabledAttr}></td>
                    <td>${buildTkDateInputHtml(acc.start, 'account', acc.id, isMerging)}</td>
                    <td><input type="number" class="user-input text-center-input" value="${acc.term}" onchange="updateTkAccountRow('${acc.id}', 'term', this.value)" ${disabledAttr}></td>
                    <td class="text-center" style="font-weight: bold; color: #555;">${acc.end || '---'}</td>
                    <td class="text-center" style="color: #1976D2; font-weight: bold;">${formatNumber(laiTamTinh)}</td>
                    <td><input type="text" class="user-input text-left-input" value="${acc.note}" onchange="updateTkAccountRow('${acc.id}', 'note', this.value)" style="font-weight: normal; color: #333;" ${disabledAttr}></td>
                    <td class="text-center">
                        <select class="user-input tk-interest-type-select" aria-label="Loại lãi" onchange="updateTkAccountRow('${acc.id}', 'interestType', this.value)" ${disabledAttr}>
                            <option value="cuoi_ky" ${interestType === TK_INTEREST_TYPES.CUOI_KY ? 'selected' : ''}>Cuối kỳ</option>
                            <option value="dau_ky" ${interestType === TK_INTEREST_TYPES.DAU_KY ? 'selected' : ''}>Đầu kỳ</option>
                            <option value="thang" ${interestType === TK_INTEREST_TYPES.THANG ? 'selected' : ''}>Tháng</option>
                        </select>
                    </td>
                    <td class="text-center">
                        <button class="action-btn" onclick="removeTkAccountRow('${acc.id}')" ${disabledAttr}>Xóa</button>
                    </td>
                </tr>`);
            });

            tbody.innerHTML = rowsHtml.join('');

            document.getElementById('tk_acc_summary').innerHTML = `<span class="tk-summary-item">TỔNG VỐN: ${formatNumber(tongVon)}</span><span class="tk-summary-item">TỔNG LÃI TẠM TÍNH ĐẾN HIỆN TẠI: ${formatNumber(tongLai)}</span><span class="tk-summary-item">SỐ LƯỢNG SỔ TK: ${appData.tkAccounts.length}</span>`;
            initTkSummaryObserver();
            fitTkSummaryFontSize(true);

            // Toggle UI Merge
            document.getElementById('th_merge_tk').style.display = isMerging ? 'table-cell' : 'none';
            const controls = document.getElementById('tk_merge_controls');
            if (isMerging) {
                controls.innerHTML = `
                    <button class="done-btn" onclick="finishMergeTkAccounts()">Done</button>
                    <button class="cancel-btn" onclick="cancelMergeTkAccounts()">Cancel</button>
                `;
            } else {
                controls.innerHTML = `<button class="merge-btn" onclick="startMergeTkAccounts()" id="btn_merge_tk">Merger</button>`;
            }
        }

        function addTkAccountRow() {
            let newId = generateId();
            let newData = { id: newId, capital: 0, rate: 0, start: '', term: 12, end: '', interestType: TK_INTEREST_TYPES.CUOI_KY, isLaiThang: false, note: '' };
            if (appData.tkAccounts.length > 0) {
                const last = appData.tkAccounts[appData.tkAccounts.length - 1]; // Sao chép dòng cuối
                newData = { ...last, id: newId, interestType: TK_INTEREST_TYPES.CUOI_KY, isLaiThang: false };
            }
            appData.tkAccounts.push(newData);
            renderTkAccounts();
            scrollToRow(`row_tk_acc_${newId}`);
        }

        function updateTkAccountRow(id, field, value) {
            const acc = appData.tkAccounts.find(a => a.id === id);
            if (acc) {
                if (field === 'capital') acc.capital = parseFormattedNumber(value);
                else if (field === 'rate' || field === 'term') acc[field] = parseFloat(value) || 0;
                else if (field === 'interestType') {
                    const normalized = normalizeTkInterestType(value);
                    acc.interestType = normalized;
                    acc.isLaiThang = (normalized === TK_INTEREST_TYPES.THANG);
                }
                else if (field === 'isLaiThang') {
                    acc.isLaiThang = Boolean(value);
                    acc.interestType = acc.isLaiThang ? TK_INTEREST_TYPES.THANG : TK_INTEREST_TYPES.CUOI_KY;
                }
                else acc[field] = value;
                renderTkAccounts();

                // Nếu update Ngày bắt đầu hoặc Kỳ hạn làm thay đổi vị trí -> Cuộn theo
                if (field === 'start' || field === 'term') {
                    scrollToRow(`row_tk_acc_${id}`);
                }
            }
        }

        function removeTkAccountRow(id) {
            appData.tkAccounts = appData.tkAccounts.filter(a => a.id !== id);
            renderTkAccounts();
        }

        function startMergeTkAccounts() {
            appData.isMergingTk = true;
            appData.mergeSelections = {};
            renderTkAccounts();
        }

        function cancelMergeTkAccounts() {
            appData.isMergingTk = false;
            appData.mergeSelections = {};
            renderTkAccounts();
        }

        function toggleMergeSelect(id, isChecked, checkboxEl = null) {
            appData.mergeSelections[id] = isChecked;
            const tr = (checkboxEl && checkboxEl.closest('tr')) || document.getElementById(`row_tk_acc_${id}`);
            if (tr) {
                const cb = checkboxEl || tr.querySelector('input[type="checkbox"]');
                if (cb) cb.checked = Boolean(isChecked);
                if (isChecked) {
                    tr.classList.remove('row-expired');
                    tr.style.backgroundColor = '#fff9c4';
                } else {
                    tr.style.backgroundColor = '';
                    if (tr.dataset.expired === '1') {
                        tr.classList.add('row-expired');
                    }
                }
                return;
            }
            renderTkAccounts();
        }

        function finishMergeTkAccounts() {
            const selectedIds = Object.keys(appData.mergeSelections).filter(id => appData.mergeSelections[id]);
            if (selectedIds.length === 0) {
                alert("Vui lòng chọn ít nhất 1 dòng để Merger!");
                return;
            }

            let totalCap = 0;
            let totalLai = 0;
            const today = new Date();
            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            const todayStr = `${year}-${month}-${day}`;
            today.setHours(0, 0, 0, 0);

            let firstSelectedAcc = null;

            selectedIds.forEach(id => {
                const acc = appData.tkAccounts.find(a => a.id === id);
                if (acc) {
                    if (!firstSelectedAcc) firstSelectedAcc = acc;
                    totalCap += acc.capital;
                    // Chỉ cộng lãi tạm tính khi là loại Cuối kỳ
                    if (getTkInterestType(acc) === TK_INTEREST_TYPES.CUOI_KY && acc.start && acc.capital > 0 && acc.rate > 0) {
                        const startD = new Date(acc.start);
                        if (!isNaN(startD) && today > startD) {
                            let calcDate = today;

                            // Tính chính xác ngày kết thúc để đối chiếu
                            const actualEndD = new Date(startD);
                            actualEndD.setUTCMonth(actualEndD.getUTCMonth() + parseInt(acc.term));
                            actualEndD.setHours(0, 0, 0, 0);

                            // Nếu ngày hiện tại lớn hơn hoặc bằng ngày kết thúc -> Ngưng tính lãi
                            if (today >= actualEndD) {
                                calcDate = actualEndD;
                            }

                            const diffTime = calcDate - startD;
                            const days = Math.floor(diffTime / (1000 * 60 * 60 * 24) + 1);
                            totalLai += (acc.capital * (acc.rate / 100) / 365) * days;
                        }
                    }
                }
            });

            // Xóa các dòng đã chọn
            appData.tkAccounts = appData.tkAccounts.filter(a => !selectedIds.includes(a.id));

            // Thêm dòng gộp mới
            const newCap = totalCap + totalLai;
            const newId = generateId();
            appData.tkAccounts.push({
                id: newId,
                capital: newCap,
                rate: firstSelectedAcc ? firstSelectedAcc.rate : 0,
                start: todayStr, // Bắt đầu từ hôm nay
                term: firstSelectedAcc ? firstSelectedAcc.term : 12,
                end: '',
                interestType: TK_INTEREST_TYPES.CUOI_KY,
                isLaiThang: false,
                note: `Đã Merger tháng ${month}/${year}`
            });

            appData.isMergingTk = false;
            appData.mergeSelections = {};
            renderTkAccounts();
            scrollToRow(`row_tk_acc_${newId}`);
        }

        function addTkRow() {
            let nextDateStr = getDateStr(new Date());
            let lastTarget = 0; let lastTerm = '';

            if (appData.tkData.length > 0) {
                const last = appData.tkData[appData.tkData.length - 1];
                lastTarget = last.target; lastTerm = last.term;
                if (last.monthStr) {
                    let dStr = last.monthStr;
                    if (dStr.length === 7) dStr += '-01';
                    const d = new Date(dStr);
                    if (!isNaN(d)) {
                        d.setMonth(d.getMonth() + 1);
                        nextDateStr = getDateStr(d);
                    }
                }
            }

            appData.tkData.push({ id: generateId(), monthStr: nextDateStr, target: lastTarget, term: lastTerm });
            renderTkTab();
        }

        function updateTkRow(id, field, value) {
            const row = appData.tkData.find(r => r.id === id);
            if (row) {
                if (field === 'target') row.target = parseFormattedNumber(value);
                else row[field] = value;
                renderTkTab();

                // Nếu update Ngày tháng làm thay đổi vị trí -> Cuộn theo
                if (field === 'monthStr') {
                    scrollToRow(`row_tk_plan_${id}`);
                }
            }
        }

        function removeTkRow(id) {
            appData.tkData = appData.tkData.filter(r => r.id !== id);
            renderTkTab();
        }

        function getTkTargetForMonth(monthStr) {
            let total = 0;
            appData.tkData.forEach(row => {
                // Cắt lấy 7 ký tự đầu (YYYY-MM) của chuỗi Ngày để map chính xác vào Bảng Thu Chi
                if (row.monthStr && row.monthStr.substring(0, 7) === monthStr) {
                    total += row.target;
                }
            });
            return total;
        }

        // --- CHI PHÍ CỐ ĐỊNH LOGIC (THU CHI TAB) ---
        function updateGlobalIncome(val) {
            appData.tongDauVao = parseFormattedNumber(val);
            document.getElementById('global_income').value = formatNumber(appData.tongDauVao);
            renderSummary();
        }

        function updateAutoRowSetting(settingId, field, value) {
            if (!appData.autoRowSettings[settingId]) {
                appData.autoRowSettings[settingId] = { isCum: true, type: '-' }; // Default values
            }
            appData.autoRowSettings[settingId][field] = value;
            renderFixedCostsSection();
            renderSummary();
        }

        function renderFixedCostsSection(force = false) {
            document.getElementById('global_income').value = formatNumber(appData.tongDauVao);
            const sec = document.getElementById('fixed_costs_section');
            if (!force && sec && sec.style.display === 'none') {
                fixedCostsDirty = true;
                return;
            }
            fixedCostsDirty = false;
            const tbody = document.getElementById('fixed_costs_tbody');
            const rowsHtml = [];

            appData.fixedCosts.forEach(cost => {
                rowsHtml.push(`<tr>
                    <td><input type="text" class="user-input text-left-input" value="${cost.name}" onchange="updateFixedCost('${cost.id}', 'name', this.value)"></td>
                    <td><input type="text" class="user-input text-center" value="${formatNumber(cost.amount)}" onfocus="this.select()" onchange="updateFixedCost('${cost.id}', 'amount', this.value)"></td>
                    <td class="text-center"><input type="checkbox" class="chk-box" ${cost.isCum ? 'checked' : ''} onchange="updateFixedCost('${cost.id}', 'isCum', this.checked)"></td>
                    <td>
                        <select class="user-input" onchange="updateFixedCost('${cost.id}', 'type', this.value)">
                            <option value="-" ${cost.type === '-' ? 'selected' : ''}>[-] Trừ vốn</option>
                            <option value="+" ${cost.type === '+' ? 'selected' : ''}>[+] Cộng vốn</option>
                            <option value="!" ${cost.type === '!' ? 'selected' : ''}>[!] Chỉ tham khảo</option>
                        </select>
                    </td>
                    <td class="text-center"><button class="action-btn" onclick="removeFixedCost('${cost.id}')">Xóa</button></td>
                </tr>`);
            });

            const currentMonthStr = getMonthStr(new Date());

            // Render Auto Row for TK
            const tkTarget = getTkTargetForMonth(currentMonthStr);
            if (tkTarget > 0) {
                let sId = 'tk';
                let isC = appData.autoRowSettings[sId]?.isCum !== undefined ? appData.autoRowSettings[sId].isCum : true;
                let typ = appData.autoRowSettings[sId]?.type || '-';
                rowsHtml.push(`<tr class="auto-row">
                    <td><input type="text" class="user-input text-left-input readonly-text" value="TK HD"></td>
                    <td><input type="text" class="user-input text-center readonly-text" value="${formatNumber(tkTarget)}"></td>
                    <td class="text-center"><input type="checkbox" class="chk-box" ${isC ? 'checked' : ''} onchange="updateAutoRowSetting('${sId}', 'isCum', this.checked)"></td>
                    <td>
                        <select class="user-input" onchange="updateAutoRowSetting('${sId}', 'type', this.value)">
                            <option value="-" ${typ === '-' ? 'selected' : ''}>[-] Trừ vốn</option>
                            <option value="+" ${typ === '+' ? 'selected' : ''}>[+] Cộng vốn</option>
                            <option value="!" ${typ === '!' ? 'selected' : ''}>[!] Chỉ tham khảo</option>
                        </select>
                    </td>
                    <td class="text-center"><i>(T${currentMonthStr.split('-')[1]})</i></td>
                </tr>`);
            }

            // Render Auto Row for Sổ
            activeSoTabs.forEach(tabId => {
                if (appData.soData[tabId].isFixedCost !== false) {
                    const interest = calculateSoInterestForMonth(tabId, currentMonthStr);
                    if (interest > 0) {
                        const name = appData.soData[tabId].name;
                        let sId = `so_${tabId}`;
                        let isC = appData.autoRowSettings[sId]?.isCum !== undefined ? appData.autoRowSettings[sId].isCum : true;
                        let typ = appData.autoRowSettings[sId]?.type || '-';

                        let splits = appData.soSplits[tabId] || [];
                        let hasSplits = splits.length > 0;

                        if (hasSplits) {
                            rowsHtml.push(`<tr class="auto-row">
                                <td><input type="text" class="user-input text-left-input readonly-text" value="${name}"></td>
                                <td><input type="text" class="user-input text-center readonly-text" value="${formatNumber(interest)}"></td>
                                <td colspan="2" class="text-center" style="color: #666; font-style: italic;">(Đã tách lợi tức)</td>
                                <td class="text-center"><button class="split-btn" onclick="openSplitModal('${tabId}')">✂ Split</button></td>
                            </tr>`);

                            let totalPercent = 0;
                            let calculatedSplits = getCalculatedSplits(interest, splits); // Gọi Helper

                            splits.forEach((sp, spIdx) => {
                                totalPercent += sp.percent;
                                let splitId = `so_${tabId}_split_${sp.id}`;
                                let spIsC = appData.autoRowSettings[splitId]?.isCum !== undefined ? appData.autoRowSettings[splitId].isCum : true;
                                let spTyp = appData.autoRowSettings[splitId]?.type || '-';
                                let spInterest = calculatedSplits.parts[spIdx]; // Dùng số đã bù trừ

                                rowsHtml.push(`<tr class="auto-row">
                                    <td><input type="text" class="user-input text-left-input readonly-text" value="&nbsp;&nbsp;↳ ${sp.name}"></td>
                                    <td><input type="text" class="user-input text-center readonly-text" value="${formatNumber(spInterest)}"></td>
                                    <td class="text-center"><input type="checkbox" class="chk-box" ${spIsC ? 'checked' : ''} onchange="updateAutoRowSetting('${splitId}', 'isCum', this.checked)"></td>
                                    <td>
                                        <select class="user-input" onchange="updateAutoRowSetting('${splitId}', 'type', this.value)">
                                            <option value="-" ${spTyp === '-' ? 'selected' : ''}>[-] Trừ vốn</option>
                                            <option value="+" ${spTyp === '+' ? 'selected' : ''}>[+] Cộng vốn</option>
                                            <option value="!" ${spTyp === '!' ? 'selected' : ''}>[!] Chỉ tham khảo</option>
                                        </select>
                                    </td>
                                    <td class="text-center"></td>
                                </tr>`);
                            });

                            if (totalPercent < 100) {
                                let remainId = `so_${tabId}_split_remain`;
                                let rmIsC = appData.autoRowSettings[remainId]?.isCum !== undefined ? appData.autoRowSettings[remainId].isCum : true;
                                let rmTyp = appData.autoRowSettings[remainId]?.type || '-';
                                let rmInterest = calculatedSplits.remain; // Dùng số Còn lại đã bù trừ

                                rowsHtml.push(`<tr class="auto-row">
                                    <td><input type="text" class="user-input text-left-input readonly-text" value="&nbsp;&nbsp;↳ Còn lại"></td>
                                    <td><input type="text" class="user-input text-center readonly-text" value="${formatNumber(rmInterest)}"></td>
                                    <td class="text-center"><input type="checkbox" class="chk-box" ${rmIsC ? 'checked' : ''} onchange="updateAutoRowSetting('${remainId}', 'isCum', this.checked)"></td>
                                    <td>
                                        <select class="user-input" onchange="updateAutoRowSetting('${remainId}', 'type', this.value)">
                                            <option value="-" ${rmTyp === '-' ? 'selected' : ''}>[-] Trừ vốn</option>
                                            <option value="+" ${rmTyp === '+' ? 'selected' : ''}>[+] Cộng vốn</option>
                                            <option value="!" ${rmTyp === '!' ? 'selected' : ''}>[!] Chỉ tham khảo</option>
                                        </select>
                                    </td>
                                    <td class="text-center"></td>
                                </tr>`);
                            }

                        } else {
                            rowsHtml.push(`<tr class="auto-row">
                                <td><input type="text" class="user-input text-left-input readonly-text" value="${name}"></td>
                                <td><input type="text" class="user-input text-center readonly-text" value="${formatNumber(interest)}"></td>
                                <td class="text-center"><input type="checkbox" class="chk-box" ${isC ? 'checked' : ''} onchange="updateAutoRowSetting('${sId}', 'isCum', this.checked)"></td>
                                <td>
                                    <select class="user-input" onchange="updateAutoRowSetting('${sId}', 'type', this.value)">
                                        <option value="-" ${typ === '-' ? 'selected' : ''}>[-] Trừ vốn</option>
                                        <option value="+" ${typ === '+' ? 'selected' : ''}>[+] Cộng vốn</option>
                                        <option value="!" ${typ === '!' ? 'selected' : ''}>[!] Chỉ tham khảo</option>
                                    </select>
                                </td>
                                <td class="text-center"><button class="split-btn" onclick="openSplitModal('${tabId}')">✂ Split</button></td>
                            </tr>`);
                        }
                    }
                }
            });

            tbody.innerHTML = rowsHtml.join('');
        }

        function addFixedCostRow() {
            appData.fixedCosts.push({ id: generateId(), name: 'Chi phí mới', amount: 0, isCum: false, type: '-' });
            renderFixedCostsSection(); renderSummary();
        }

        function updateFixedCost(id, field, value) {
            const cost = appData.fixedCosts.find(c => c.id === id);
            if (cost) {
                if (field === 'amount') cost.amount = parseFormattedNumber(value);
                else cost[field] = value;
                renderFixedCostsSection(); renderSummary();
            }
        }

        function removeFixedCost(id) {
            appData.fixedCosts = appData.fixedCosts.filter(c => c.id !== id);
            renderFixedCostsSection(); renderSummary();
        }

        // --- SPLIT MODAL LOGIC ---
        function openSplitModal(tabId) {
            let milestones = getSoMilestones(tabId);
            let previewAmount = 0;
            if (milestones.length > 0) previewAmount = milestones[0].roundedInterest;

            currentSplitTabId = tabId;
            currentSplitPreviewAmount = previewAmount;
            currentSplitDataTemp = JSON.parse(JSON.stringify(appData.soSplits[tabId] || []));

            document.getElementById('split_modal_title').innerText = `TÁCH LỢI TỨC: ${appData.soData[tabId].name}`;
            document.getElementById('split_modal').style.display = 'flex';
            renderSplitModalBody();
        }

        function closeSplitModal() {
            document.getElementById('split_modal').style.display = 'none';
        }

        // --- LOGIC LÀM TRÒN & BÙ TRỪ SPLIT ---
        function getCalculatedSplits(totalInterest, splitsData) {
            if (!totalInterest || totalInterest <= 0) return { parts: [], remain: 0 };

            let totalPercent = 0;
            let rawParts = [];

            // 1. Tính số thô và làm tròn cơ bản
            splitsData.forEach((sp, idx) => {
                totalPercent += sp.percent;
                let fee = sp.fee || 0;
                let rawAmount = (totalInterest * sp.percent) / 100 - fee;
                let roundedAmount = Math.round(rawAmount / 1000) * 1000;
                rawParts.push({ index: idx, isRemain: false, raw: rawAmount, rounded: roundedAmount });
            });

            // 2. Xử lý phần "Còn lại"
            if (totalPercent < 100) {
                let remainRaw = (totalInterest * (100 - totalPercent)) / 100;
                let remainRounded = Math.round(remainRaw / 1000) * 1000;
                rawParts.push({ index: -1, isRemain: true, raw: remainRaw, rounded: remainRounded });
            }

            // 3. Tính độ lệch và bù trừ vào phần NHỎ NHẤT
            if (rawParts.length > 0) {
                let sumRaw = rawParts.reduce((sum, p) => sum + p.raw, 0);
                let sumRounded = rawParts.reduce((sum, p) => sum + p.rounded, 0);

                // Độ lệch giữa Tổng gốc và Tổng sau khi làm tròn
                let diff = Math.round(sumRaw) - sumRounded;

                if (diff !== 0) {
                    let minIndex = 0;
                    let minVal = Infinity;
                    rawParts.forEach((p, i) => {
                        if (p.rounded < minVal) {
                            minVal = p.rounded;
                            minIndex = i;
                        }
                    });
                    // Nhồi tiền chênh lệch vào phần có giá trị nhỏ nhất
                    rawParts[minIndex].rounded += diff;
                }
            }

            // 4. Trả về format dễ map dữ liệu
            let resultParts = [];
            let resultRemain = 0;
            rawParts.forEach(p => {
                if (p.isRemain) resultRemain = p.rounded;
                else resultParts[p.index] = p.rounded;
            });

            return { parts: resultParts, remain: resultRemain };
        }

        function renderSplitModalBody() {
            const tbody = document.getElementById('split_modal_body');
            let calculatedPreview = getCalculatedSplits(currentSplitPreviewAmount, currentSplitDataTemp);
            const rowsHtml = [];
            currentSplitDataTemp.forEach((sp, idx) => {
                let fee = sp.fee || 0;
                let amount = calculatedPreview.parts[idx];
                rowsHtml.push(`
                    <tr>
                        <td><input type="text" class="user-input text-left-input" value="${sp.name}" onchange="updateSplitTemp(${idx}, 'name', this.value)"></td>
                        <td><input type="number" step="0.1" class="user-input text-center-input" value="${sp.percent}" onchange="updateSplitTemp(${idx}, 'percent', this.value)"></td>
                        <td><input type="text" class="user-input text-center" value="${formatNumber(fee)}" onfocus="this.select()" onchange="updateSplitTemp(${idx}, 'fee', this.value)"></td>
                        <td class="text-center" style="font-weight:bold; color:#1565c0; padding-right:10px;">${formatNumber(amount)}</td>
                        <td class="text-center"><button class="action-btn" onclick="removeSplitTempRow(${idx})">Xóa</button></td>
                    </tr>
                `);
            });
            tbody.innerHTML = rowsHtml.join('');
        }

        function addSplitTempRow() {
            currentSplitDataTemp.push({ id: generateId(), name: 'Mục tách mới', percent: 0, fee: 0 });
            renderSplitModalBody();
        }

        function updateSplitTemp(idx, field, val) {
            if (field === 'percent') currentSplitDataTemp[idx].percent = parseFloat(val) || 0;
            else if (field === 'fee') currentSplitDataTemp[idx].fee = parseFormattedNumber(val) || 0;
            else currentSplitDataTemp[idx].name = val;
            renderSplitModalBody();
        }

        function removeSplitTempRow(idx) {
            currentSplitDataTemp.splice(idx, 1);
            renderSplitModalBody();
        }

        function saveSplitModal() {
            let total = currentSplitDataTemp.reduce((sum, sp) => sum + sp.percent, 0);
            if (total > 100) {
                alert("Tổng tỷ lệ không được vượt quá 100%!");
                return;
            }
            if (currentSplitDataTemp.length > 0) {
                appData.soSplits[currentSplitTabId] = currentSplitDataTemp;
            } else {
                delete appData.soSplits[currentSplitTabId];
            }
            closeSplitModal();
            renderFixedCostsSection();
            renderSummary();
        }

        // --- TỔNG KẾT LOGIC (MATRIX) ---
        function getAllDistinctCosts() {
            let list = [];
            appData.fixedCosts.forEach(c => {
                list.push({ isDynamic: false, id: c.id, name: c.name, type: c.type, isCum: c.isCum, staticAmount: c.amount, monthlyValues: c.monthlyValues || {} });
            });

            let hasTk = appData.tkData.some(t => t.target > 0);
            if (hasTk) {
                let isC = appData.autoRowSettings['tk']?.isCum !== undefined ? appData.autoRowSettings['tk'].isCum : true;
                let typ = appData.autoRowSettings['tk']?.type || '-';
                list.push({ isDynamic: true, dynamicSource: 'tk', name: 'TK HD', type: typ, isCum: isC });
            }

            activeSoTabs.forEach(tabId => {
                if (appData.soData[tabId].capital > 0 && appData.soData[tabId].isFixedCost !== false) {
                    let sId = `so_${tabId}`;
                    let isC = appData.autoRowSettings[sId]?.isCum !== undefined ? appData.autoRowSettings[sId].isCum : true;
                    let typ = appData.autoRowSettings[sId]?.type || '-';

                    let splits = appData.soSplits[tabId] || [];
                    if (splits.length > 0) {
                        let totalPercent = 0;
                        splits.forEach(sp => {
                            totalPercent += sp.percent;
                            let splitId = `so_${tabId}_split_${sp.id}`;
                            let spIsC = appData.autoRowSettings[splitId]?.isCum !== undefined ? appData.autoRowSettings[splitId].isCum : true;
                            let spTyp = appData.autoRowSettings[splitId]?.type || '-';

                            list.push({ isDynamic: true, dynamicSource: 'so_split', tabId: tabId, splitIndex: splits.indexOf(sp), percent: sp.percent, fee: sp.fee || 0, name: `${sp.name}`, type: spTyp, isCum: spIsC });
                        });
                        if (totalPercent < 100) {
                            let remainId = `so_${tabId}_split_remain`;
                            let rmIsC = appData.autoRowSettings[remainId]?.isCum !== undefined ? appData.autoRowSettings[remainId].isCum : true;
                            let rmTyp = appData.autoRowSettings[remainId]?.type || '-';

                            // Tạo mục còn lại
                            list.push({ isDynamic: true, dynamicSource: 'so_split_remain', tabId: tabId, percent: 100 - totalPercent, name: `${appData.soData[tabId].name} (Còn lại)`, type: rmTyp, isCum: rmIsC });
                        }
                    } else {
                        list.push({ isDynamic: true, dynamicSource: 'so', tabId: tabId, name: `${appData.soData[tabId].name}`, type: typ, isCum: isC });
                    }
                }
            });

            return list;
        }

        function buildSummaryCalcCache(allCosts, currentMonthStr) {
            const tkTargetByMonth = Object.create(null);
            for (let i = 0; i < appData.tkData.length; i++) {
                const row = appData.tkData[i];
                if (row.monthStr) {
                    const ym = row.monthStr.substring(0, 7);
                    tkTargetByMonth[ym] = (tkTargetByMonth[ym] || 0) + row.target;
                }
            }

            const soInterestByTab = Object.create(null);
            const seenTabs = new Set();
            for (let i = 0; i < allCosts.length; i++) {
                const c = allCosts[i];
                if (c.tabId && !seenTabs.has(c.tabId)) {
                    seenTabs.add(c.tabId);
                    const milestones = getSoMilestones(c.tabId);
                    const map = Object.create(null);
                    for (let j = 0; j < milestones.length; j++) {
                        const m = milestones[j];
                        map[m.monthStr] = (map[m.monthStr] || 0) + m.roundedInterest;
                    }
                    soInterestByTab[c.tabId] = map;
                }
            }

            const splitCache = Object.create(null);
            return {
                currentMonthStr,
                tkTargetByMonth,
                soInterestByTab,
                splitCache,
                getSoInterest(tabId, monthStr) {
                    const tabMap = soInterestByTab[tabId];
                    let totalInterest = (tabMap && tabMap[monthStr]) || 0;
                    if (totalInterest === 0 && monthStr <= currentMonthStr) {
                        if (appData.historicalSoInterest && appData.historicalSoInterest[tabId] && appData.historicalSoInterest[tabId][monthStr]) {
                            return appData.historicalSoInterest[tabId][monthStr];
                        }
                    }
                    return totalInterest;
                },
                getSplits(tabId, monthStr) {
                    const key = `${tabId}|${monthStr}`;
                    if (splitCache[key] === undefined) {
                        const totalInt = this.getSoInterest(tabId, monthStr);
                        splitCache[key] = getCalculatedSplits(totalInt, appData.soSplits[tabId] || []);
                    }
                    return splitCache[key];
                }
            };
        }

        function getCostValue(costObj, monthStr, calcCache = null) {
            if (!costObj.isDynamic) {
                return (costObj.monthlyValues && costObj.monthlyValues[monthStr] !== undefined)
                    ? costObj.monthlyValues[monthStr]
                    : costObj.staticAmount;
            }
            if (costObj.dynamicSource === 'tk') {
                return calcCache ? (calcCache.tkTargetByMonth[monthStr] || 0) : getTkTargetForMonth(monthStr);
            }
            if (costObj.dynamicSource === 'so') {
                return calcCache ? calcCache.getSoInterest(costObj.tabId, monthStr) : calculateSoInterestForMonth(costObj.tabId, monthStr);
            }
            if (costObj.dynamicSource === 'so_split') {
                let calculated = calcCache
                    ? calcCache.getSplits(costObj.tabId, monthStr)
                    : getCalculatedSplits(calculateSoInterestForMonth(costObj.tabId, monthStr), appData.soSplits[costObj.tabId] || []);
                return calculated.parts[costObj.splitIndex];
            }
            if (costObj.dynamicSource === 'so_split_remain') {
                let calculated = calcCache
                    ? calcCache.getSplits(costObj.tabId, monthStr)
                    : getCalculatedSplits(calculateSoInterestForMonth(costObj.tabId, monthStr), appData.soSplits[costObj.tabId] || []);
                return calculated.remain;
            }
            return 0;
        }

        function updateManualDeficit(monthStr, val) {
            appData.manualDeficit[monthStr] = parseFormattedNumber(val);
            renderSummary();
        }

        function updateManualNav(monthStr, val) {
            let parsed = parseFormattedNumber(val);
            if (val.trim() === '' || isNaN(parsed)) delete appData.manualNav[monthStr];
            else appData.manualNav[monthStr] = parsed;
            renderSummary();
        }

        // --- LOGIC GHI CHÚ BẢNG TỔNG KẾT ---
        let summaryNoteLastComputedRemain = null;
        let cachedSummaryNoteWrapper = null;
        let summaryNoteDialogBound = false;
        let summaryNoteCopyTimer = null;

        function formatDotInteger(num) {
            if (num === null || num === undefined || isNaN(num)) return '';
            return VN_NUMBER_FORMATTER.format(Math.round(num)).replace(/,/g, '.');
        }

        function parseSummaryNoteInteger(str) {
            const raw = String(str ?? '').trim();
            if (!raw) return null;
            const isNegative = raw.startsWith('-');
            const digits = raw.replace(/\D/g, '');
            if (!digits) return null;
            const value = parseInt(digits, 10);
            if (isNaN(value)) return null;
            return isNegative && value !== 0 ? -value : value;
        }

        function normalizeSummaryNote(raw) {
            if (raw && typeof raw === 'object') {
                const text = typeof raw.text === 'string' ? raw.text : '';
                const remain = typeof raw.remain === 'number' && !isNaN(raw.remain)
                    ? Math.round(raw.remain)
                    : Math.round(parseFormattedNumber(raw.remain));
                return { text, remain };
            }
            if (typeof raw === 'string') {
                const trimmed = raw.trim();
                if (!trimmed) return { text: '', remain: 0 };
                const match = /^(.*?)\s*(-?\d[\d.]*)\s*$/.exec(trimmed);
                if (match) {
                    return {
                        text: match[1].trim(),
                        remain: Math.round(parseFormattedNumber(match[2]))
                    };
                }
                return { text: trimmed, remain: 0 };
            }
            return { text: '', remain: 0 };
        }

        function getSummaryNoteElements() {
            return {
                wrapper: document.getElementById('summary_note_wrapper'),
                amountInput: document.getElementById('summary_note_amount_input'),
                textInput: document.getElementById('summary_note_text_input'),
                remainDisplay: document.getElementById('summary_note_remain_display'),
                totalMain: document.getElementById('summary_note_total_main'),
                totalLast4: document.getElementById('summary_note_total_last4'),
                saveBtn: document.getElementById('summary_note_save_btn'),
                discardDialog: document.getElementById('summary_note_discard_dialog')
            };
        }

        function setIoControlsDisabled(disabled) {
            document.querySelectorAll('.io-controls .io-btn').forEach(btn => {
                btn.disabled = !!disabled;
            });
        }

        function isSummaryNoteDiscardDialogOpen() {
            const discardDialog = document.getElementById('summary_note_discard_dialog');
            return !!(discardDialog && discardDialog.open);
        }

        function ensureSummaryNoteDialogBound() {
            if (summaryNoteDialogBound) return;
            const { discardDialog } = getSummaryNoteElements();
            if (!discardDialog) return;
            summaryNoteDialogBound = true;
            discardDialog.addEventListener('close', function () {
                setIoControlsDisabled(false);
                const choice = discardDialog.returnValue;
                discardDialog.returnValue = '';
                if (choice === 'ok') {
                    closeSummaryNote();
                } else {
                    const { wrapper, saveBtn } = getSummaryNoteElements();
                    if (wrapper) wrapper.classList.add('show');
                    if (saveBtn) saveBtn.focus();
                }
            });
        }

        function syncSummaryNoteInputsFromState() {
            const saved = normalizeSummaryNote(appData.summaryNote);
            appData.summaryNote = saved;
            const { amountInput, textInput, remainDisplay, totalMain, totalLast4 } = getSummaryNoteElements();
            if (textInput) textInput.value = saved.text;
            if (remainDisplay) remainDisplay.textContent = formatDotInteger(saved.remain);
            if (amountInput) amountInput.value = '';
            if (totalMain) totalMain.textContent = '';
            if (totalLast4) totalLast4.textContent = '';
            summaryNoteLastComputedRemain = null;
        }

        function updateSummaryNoteCalculation() {
            const saved = normalizeSummaryNote(appData.summaryNote);
            const { amountInput, totalMain, totalLast4 } = getSummaryNoteElements();
            if (!amountInput || !totalMain || !totalLast4) return;

            const amountVal = parseSummaryNoteInteger(amountInput.value);
            if (amountVal === null) {
                summaryNoteLastComputedRemain = null;
                totalMain.textContent = '';
                totalLast4.textContent = '';
                return;
            }

            const total = amountVal + saved.remain;
            const mainPart = Math.trunc(total / 10000) * 10000;
            const last4Part = total - mainPart;
            summaryNoteLastComputedRemain = last4Part;
            totalMain.textContent = formatDotInteger(mainPart);
            totalLast4.textContent = formatDotInteger(last4Part);
        }

        function handleSummaryNoteAmountInput(inputEl) {
            if (!inputEl) return;
            const raw = inputEl.value;
            const caretPos = inputEl.selectionStart ?? raw.length;
            const digitsBeforeCaret = raw.slice(0, caretPos).replace(/\D/g, '').length;
            const trimmed = raw.trim();

            if (!trimmed) {
                inputEl.value = '';
                updateSummaryNoteCalculation();
                return;
            }
            if (trimmed === '-') {
                inputEl.value = '-';
                updateSummaryNoteCalculation();
                return;
            }

            const parsed = parseSummaryNoteInteger(raw);
            if (parsed === null) {
                inputEl.value = '';
                updateSummaryNoteCalculation();
                return;
            }

            const formatted = formatDotInteger(parsed);
            inputEl.value = formatted;

            let newCaret = formatted.length;
            if (digitsBeforeCaret === 0) {
                newCaret = formatted.startsWith('-') ? 1 : 0;
            } else {
                let seenDigits = 0;
                for (let i = 0; i < formatted.length; i++) {
                    if (/\d/.test(formatted[i])) {
                        seenDigits++;
                        if (seenDigits === digitsBeforeCaret) {
                            newCaret = i + 1;
                            break;
                        }
                    }
                }
            }
            if (typeof inputEl.setSelectionRange === 'function') {
                inputEl.setSelectionRange(newCaret, newCaret);
            }
            updateSummaryNoteCalculation();
        }

        function formatSummaryNoteAmountInput(inputEl) {
            if (!inputEl) return;
            const parsed = parseSummaryNoteInteger(inputEl.value);
            inputEl.value = parsed === null ? '' : formatDotInteger(parsed);
            updateSummaryNoteCalculation();
        }

        function handleSummaryNoteTextInput() {
            // Dirty state is computed dynamically from current inputs vs saved appData.summaryNote
        }

        function isSummaryNoteDirty() {
            const saved = normalizeSummaryNote(appData.summaryNote);
            const { amountInput, textInput } = getSummaryNoteElements();
            const textChanged = textInput ? textInput.value !== saved.text : false;
            const amountEntered = amountInput ? amountInput.value.trim() !== '' : false;
            return textChanged || amountEntered;
        }

        function resetSummaryNoteSaveButtonFeedback() {
            if (summaryNoteCopyTimer) {
                clearTimeout(summaryNoteCopyTimer);
                summaryNoteCopyTimer = null;
            }
            const { saveBtn } = getSummaryNoteElements();
            if (saveBtn) {
                saveBtn.textContent = 'Save';
                saveBtn.classList.remove('is-copied');
            }
        }

        function copyTextFallback(text) {
            const tempArea = document.createElement('textarea');
            tempArea.value = text;
            tempArea.setAttribute('readonly', '');
            tempArea.style.position = 'fixed';
            tempArea.style.top = '-9999px';
            tempArea.style.left = '-9999px';
            tempArea.style.opacity = '0';
            document.body.appendChild(tempArea);
            tempArea.focus();
            tempArea.select();
            tempArea.setSelectionRange(0, text.length);
            let copied = false;
            try {
                copied = document.execCommand('copy');
            } catch (err) {
                copied = false;
            }
            document.body.removeChild(tempArea);
            return copied;
        }

        function copySummaryNoteMainValue(valueToCopy) {
            if (!valueToCopy) return;
            const showCopiedFeedback = () => {
                const { saveBtn } = getSummaryNoteElements();
                if (!saveBtn) return;
                resetSummaryNoteSaveButtonFeedback();
                saveBtn.textContent = '✓ Đã lưu & Copy';
                saveBtn.classList.add('is-copied');
                summaryNoteCopyTimer = setTimeout(() => {
                    resetSummaryNoteSaveButtonFeedback();
                }, 1500);
            };

            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function' && window.isSecureContext) {
                navigator.clipboard.writeText(valueToCopy).then(() => {
                    showCopiedFeedback();
                }).catch(() => {
                    if (copyTextFallback(valueToCopy)) showCopiedFeedback();
                });
            } else if (copyTextFallback(valueToCopy)) {
                showCopiedFeedback();
            }
        }

        function openSummaryNote() {
            ensureSummaryNoteDialogBound();
            const { wrapper, amountInput } = getSummaryNoteElements();
            if (!wrapper) return;
            resetSummaryNoteSaveButtonFeedback();
            syncSummaryNoteInputsFromState();
            wrapper.classList.add('show');
            if (amountInput) amountInput.focus();
        }

        function closeSummaryNote() {
            resetSummaryNoteSaveButtonFeedback();
            const { wrapper, amountInput, totalMain, totalLast4 } = getSummaryNoteElements();
            if (wrapper) wrapper.classList.remove('show');
            if (amountInput) amountInput.value = '';
            if (totalMain) totalMain.textContent = '';
            if (totalLast4) totalLast4.textContent = '';
            summaryNoteLastComputedRemain = null;
        }

        function requestCloseSummaryNote() {
            const { wrapper, discardDialog } = getSummaryNoteElements();
            if (!wrapper || !wrapper.classList.contains('show')) return;
            if (!isSummaryNoteDirty()) {
                closeSummaryNote();
                return;
            }
            ensureSummaryNoteDialogBound();
            if (discardDialog && typeof discardDialog.showModal === 'function') {
                if (!discardDialog.open) {
                    discardDialog.returnValue = '';
                    setIoControlsDisabled(true);
                    discardDialog.showModal();
                }
            } else {
                setIoControlsDisabled(true);
                const ok = confirm("Dữ liệu ghi chú tháng đã thay đổi nhưng chưa bấm Save. Nếu tắt popup sẽ mất dữ liệu vừa nhập.");
                setIoControlsDisabled(false);
                if (ok) closeSummaryNote();
            }
        }

        function saveSummaryNote() {
            const saved = normalizeSummaryNote(appData.summaryNote);
            const { textInput, totalMain } = getSummaryNoteElements();
            const nextText = textInput ? textInput.value : saved.text;
            const valueToCopy = (summaryNoteLastComputedRemain !== null && totalMain)
                ? totalMain.textContent.trim()
                : '';
            const nextRemain = summaryNoteLastComputedRemain !== null
                ? summaryNoteLastComputedRemain
                : saved.remain;

            appData.summaryNote = {
                text: nextText,
                remain: nextRemain
            };

            if (valueToCopy) {
                copySummaryNoteMainValue(valueToCopy);
            } else {
                resetSummaryNoteSaveButtonFeedback();
            }

            // Giữ popup mở, cập nhật ngay ô tồn (2) thành (3) và xóa trống ô (1) + Dòng 2
            syncSummaryNoteInputsFromState();
        }

        function toggleSummaryNote(event) {
            event.stopPropagation();
            const { wrapper } = getSummaryNoteElements();
            if (!wrapper) return;
            if (wrapper.classList.contains('show')) {
                requestCloseSummaryNote();
            } else {
                openSummaryNote();
            }
        }

        // Tự động đóng popup ghi chú khi click ra ngoài (chặn ở pha capture khi chưa lưu để không kích hoạt nút Lưu/Nạp dữ liệu)
        document.addEventListener('click', function (event) {
            const discardDialog = document.getElementById('summary_note_discard_dialog');
            if (discardDialog && (discardDialog.open || discardDialog.contains(event.target))) return;
            if (!cachedSummaryNoteWrapper) {
                cachedSummaryNoteWrapper = document.getElementById('summary_note_wrapper');
            }
            if (cachedSummaryNoteWrapper && cachedSummaryNoteWrapper.classList.contains('show')) {
                if (cachedSummaryNoteWrapper.contains(event.target)) return;
                if (isSummaryNoteDirty()) {
                    event.preventDefault();
                    event.stopPropagation();
                }
                requestCloseSummaryNote();
            }
        }, true);

        document.addEventListener('keydown', function (event) {
            if (event.key !== 'Escape') return;
            const discardDialog = document.getElementById('summary_note_discard_dialog');
            if (discardDialog && discardDialog.open) return;
            if (!cachedSummaryNoteWrapper) {
                cachedSummaryNoteWrapper = document.getElementById('summary_note_wrapper');
            }
            if (cachedSummaryNoteWrapper && cachedSummaryNoteWrapper.classList.contains('show')) {
                event.preventDefault();
                requestCloseSummaryNote();
            }
        });

        // --- LOGIC CHỈNH SỬA CHI PHÍ CỐ ĐỊNH THEO THÁNG ---
        function updateFixedCostMonthly(costId, monthStr, value) {
            const cost = appData.fixedCosts.find(c => c.id === costId);
            if (cost) {
                if (!cost.monthlyValues) cost.monthlyValues = {};
                let parsed = parseFormattedNumber(value);
                if (value.trim() === '' || isNaN(parsed)) {
                    delete cost.monthlyValues[monthStr]; // Trở về mức giá mặc định nếu để trống
                } else {
                    cost.monthlyValues[monthStr] = parsed;
                }
                renderSummary();
            }
        }

        function renderSummary() {
            const viewMode = parseInt(document.getElementById('view_filter').value);
            const currentD = new Date();
            const currentMonthStr = getMonthStr(currentD);

            let baseD = new Date(currentD.getFullYear(), currentD.getMonth() - 1, 1);
            let monthsToCalc = [];
            for (let i = 0; i < 12; i++) {
                monthsToCalc.push(getMonthStr(baseD));
                baseD.setMonth(baseD.getMonth() + 1);
            }

            let monthsToRender = [];
            if (viewMode === 1) monthsToRender.push(currentMonthStr);
            else monthsToRender = monthsToCalc;

            const thRow = document.getElementById('summary_th_row');
            const thParts = ['<th>Hạng mục</th>'];
            monthsToRender.forEach(mStr => {
                thParts.push(`<th>${formatDisplayMonth(mStr)}</th>`);
            });
            thRow.innerHTML = thParts.join('');

            const allCosts = getAllDistinctCosts();
            const calcCache = buildSummaryCalcCache(allCosts, currentMonthStr);

            let matrixData = {
                rows1: [], row2SumChi: {}, rowSumThu: {}, row3ThieuDau: {},
                row4ThieuCuoi: {}, row5Ton: {}, row6BeChuyen: {}, autoThieuDau: {}
            };

            allCosts.forEach((c, idx) => { matrixData.rows1[idx] = { name: c.name, type: c.type, vals: {} }; });

            let previousTon = 0;

            monthsToCalc.forEach((mStr, mIdx) => {
                let tongChi = 0; let tongThuPlus = 0; let beChuyen = 0;

                allCosts.forEach((c, idx) => {
                    const val = getCostValue(c, mStr, calcCache);
                    matrixData.rows1[idx].vals[mStr] = val;
                    if (c.type === '-') tongChi += val;
                    if (c.type === '+') tongThuPlus += val;
                    if (c.isCum && c.type !== '!') beChuyen += val;
                });

                matrixData.row2SumChi[mStr] = tongChi;
                matrixData.rowSumThu[mStr] = tongThuPlus;
                matrixData.row6BeChuyen[mStr] = beChuyen;

                let autoThieuDau = (-previousTon) || 0; // Nếu Tồn > 0 thì Thiếu đầu < 0, Tồn < 0 thì Thiếu đầu > 0
                matrixData.autoThieuDau[mStr] = autoThieuDau;

                // Chỉ cột đầu tiên (M-1) đọc mốc chuyển kỳ đã lưu từ JSON (nếu có);
                // từ cột thứ 2 trở đi luôn chạy tự động theo -TỒN của tháng liền trước.
                let thieuDau = (mIdx === 0 && appData.manualThieuDau[mStr] !== undefined)
                    ? appData.manualThieuDau[mStr]
                    : autoThieuDau;
                matrixData.row3ThieuDau[mStr] = thieuDau;

                let thieuCuoi = appData.manualDeficit[mStr] || 0;
                matrixData.row4ThieuCuoi[mStr] = thieuCuoi;

                let activeNav = appData.manualNav[mStr] !== undefined ? appData.manualNav[mStr] : appData.tongDauVao;
                let ton = (activeNav + tongThuPlus) - tongChi - thieuDau - thieuCuoi;
                matrixData.row5Ton[mStr] = ton;

                previousTon = ton;
            });
            lastCalculatedThieuDau = Object.assign({}, matrixData.row3ThieuDau);

            const tbody = document.getElementById('summary_tb_row');
            const tbodyParts = [];
            const navPlaceholderText = formatNumber(appData.tongDauVao);

            // ROW 0: NAV
            tbodyParts.push('<tr style="background:#e3f2fd;"><td><strong style="color:#1565c0;">Tổng đầu vào (NAV)</strong></td>');
            monthsToRender.forEach(mStr => {
                let val = appData.manualNav[mStr] !== undefined ? appData.manualNav[mStr] : '';
                tbodyParts.push(`<td><input type="text" class="user-input text-center" placeholder="${navPlaceholderText}" value="${formatNumber(val)}" onfocus="this.select()" onchange="updateManualNav('${mStr}', this.value)" style="background:transparent;border:none;border-bottom: 1px dashed #999;background:#e3f2fd;"></td>`);
            });
            tbodyParts.push('</tr>');

            // ROWS 1: CHI PHÍ
            allCosts.forEach((c, idx) => {
                if (c.type === '!') return;
                const staticPlaceholder = !c.isDynamic ? formatNumber(c.staticAmount) : '';
                tbodyParts.push(`<tr><td>${c.name} ${c.type === '+' ? '[+]' : ''}</td>`);
                monthsToRender.forEach(mStr => {
                    let tdVal = matrixData.rows1[idx].vals[mStr];
                    if (!c.isDynamic) { // Render thẻ Input cho Chi phí cố định
                        let actualInputVal = (c.monthlyValues && c.monthlyValues[mStr] !== undefined) ? c.monthlyValues[mStr] : '';
                        tbodyParts.push(`<td><input type="text" class="user-input text-center" placeholder="${staticPlaceholder}" value="${formatNumber(actualInputVal)}" onfocus="this.select()" onchange="updateFixedCostMonthly('${c.id}', '${mStr}', this.value)" style="background:transparent; border:none; border-bottom: 1px dashed #999;"></td>`);
                    } else { // Text cho các nguồn tự động (TK, Sổ...)
                        tbodyParts.push(`<td class="text-center">${formatNumber(tdVal)}</td>`);
                    }
                });
                tbodyParts.push('</tr>');
            });

            tbodyParts.push('<tr class="total-row"><td>TỔNG CHI PHÍ (-)</td>');
            monthsToRender.forEach(mStr => {
                tbodyParts.push(`<td class="text-center" style="color:#b71c1c;">${formatNumber(matrixData.row2SumChi[mStr])}</td>`);
            });
            tbodyParts.push('</tr>');

            tbodyParts.push('<tr class="highlight-row"><td>Thiếu đầu tháng</td>');
            monthsToRender.forEach(mStr => {
                const thieuDauVal = matrixData.row3ThieuDau[mStr];
                tbodyParts.push(`<td class="text-center">${formatNumber(thieuDauVal)}</td>`);
            });
            tbodyParts.push('</tr>');

            tbodyParts.push('<tr style="background:#fff3e0;"><td>Thiếu cuối tháng</td>');
            monthsToRender.forEach(mStr => {
                let v = appData.manualDeficit[mStr] || 0;
                tbodyParts.push(`<td><input type="text" class="user-input text-center" style="background:transparent;border:none;border-bottom: 1px dashed #999;background:#fff3e0;" value="${formatNumber(v)}" onfocus="this.select()" onchange="updateManualDeficit('${mStr}', this.value)"></td>`);
            });
            tbodyParts.push('</tr>');

            tbodyParts.push('<tr class="ton-row"><td>TỒN</td>');
            monthsToRender.forEach(mStr => {
                let ton = matrixData.row5Ton[mStr];
                tbodyParts.push(`<td class="text-center ${ton < 0 ? 'profit-neg' : 'profit-pos'}">${formatNumber(ton)}</td>`);
            });
            tbodyParts.push('</tr>');

            tbodyParts.push('<tr class="total-row"><td>Bé chuyển anh trước ngày 7</td>');
            monthsToRender.forEach(mStr => {
                tbodyParts.push(`<td class="text-center">${formatNumber(matrixData.row6BeChuyen[mStr])}</td>`);
            });
            tbodyParts.push('</tr>');

            allCosts.forEach((c, idx) => {
                if (c.type !== '!') return;
                const staticPlaceholder = !c.isDynamic ? formatNumber(c.staticAmount) : '';
                tbodyParts.push(`<tr><td>${c.name}</td>`);
                monthsToRender.forEach(mStr => {
                    let tdVal = matrixData.rows1[idx].vals[mStr];
                    if (!c.isDynamic) {
                        let actualInputVal = (c.monthlyValues && c.monthlyValues[mStr] !== undefined) ? c.monthlyValues[mStr] : '';
                        tbodyParts.push(`<td><input type="text" class="user-input text-center" placeholder="${staticPlaceholder}" value="${formatNumber(actualInputVal)}" onfocus="this.select()" onchange="updateFixedCostMonthly('${c.id}', '${mStr}', this.value)" style="background:transparent; border:none; border-bottom: 1px dashed #999; color:#777;"></td>`);
                    } else {
                        tbodyParts.push(`<td class="text-center" style="color:#777;">${formatNumber(tdVal)}</td>`);
                    }
                });
                tbodyParts.push('</tr>');
            });

            tbody.innerHTML = tbodyParts.join('');
        }

        // --- LƯU / NẠP DATA ---
        function saveData() {
            if (isSummaryNoteDiscardDialogOpen()) return;
            if (!appData.historicalSoInterest) appData.historicalSoInterest = {};
            const currentD = new Date();
            const prevD = new Date(currentD.getFullYear(), currentD.getMonth() - 1, 1);
            const nextD = new Date(currentD.getFullYear(), currentD.getMonth() + 1, 1);

            const currentMonthStr = getMonthStr(currentD);
            const prevMonthStr = getMonthStr(prevD);
            const nextMonthStr = getMonthStr(nextD);

            const allowedMonths = [prevMonthStr, currentMonthStr, nextMonthStr]; // M-1, M, M+1
            const allowedMonthsSet = new Set(allowedMonths);
            const activeSoTabsSet = new Set(activeSoTabs);

            // 1. Chốt cứng Thiếu đầu tháng của M-1, M và M+1 vào data save
            allowedMonths.forEach(mStr => {
                if (lastCalculatedThieuDau[mStr] !== undefined) {
                    appData.manualThieuDau[mStr] = lastCalculatedThieuDau[mStr];
                }
            });

            // 2. Dọn rác (Garbage Collection): Chỉ giữ lại data của M-1, M, M+1
            ['manualDeficit', 'manualThieuDau', 'manualNav'].forEach(field => {
                if (appData[field]) {
                    Object.keys(appData[field]).forEach(key => {
                        if (!allowedMonthsSet.has(key)) {
                            delete appData[field][key];
                        }
                    });
                }
            });

            // 3. Dọn rác historicalSoInterest: Xóa sổ đã đóng, chỉ giữ 3 tháng (M-1, M, M+1) cho sổ còn sống
            Object.keys(appData.historicalSoInterest).forEach(tabId => {
                if (!activeSoTabsSet.has(tabId)) {
                    delete appData.historicalSoInterest[tabId];
                } else {
                    Object.keys(appData.historicalSoInterest[tabId]).forEach(monthStr => {
                        if (!allowedMonthsSet.has(monthStr)) {
                            delete appData.historicalSoInterest[tabId][monthStr];
                        }
                    });
                }
            });

            // Tính milestones 1 lần cho mỗi sổ còn sống để dùng chung bước 3 & 4
            const milestonesByTab = Object.create(null);
            activeSoTabs.forEach(tabId => {
                if (!appData.historicalSoInterest[tabId]) appData.historicalSoInterest[tabId] = {};
                const milestones = getSoMilestones(tabId);
                milestonesByTab[tabId] = milestones;
                milestones.forEach(m => {
                    if (allowedMonthsSet.has(m.monthStr) && m.roundedInterest > 0) {
                        appData.historicalSoInterest[tabId][m.monthStr] = m.roundedInterest;
                    }
                });
            });

            // 4. Dọn rác transferred.so: Xóa check của sổ đã đóng, xóa check của tháng không tồn tại trong sổ
            if (appData.transferred && appData.transferred.so) {
                Object.keys(appData.transferred.so).forEach(tabId => {
                    if (!activeSoTabsSet.has(tabId)) {
                        delete appData.transferred.so[tabId];
                    } else {
                        const milestones = milestonesByTab[tabId] || [];
                        const validMonthsSet = new Set(milestones.map(m => m.monthStr));
                        Object.keys(appData.transferred.so[tabId]).forEach(monthStr => {
                            if (!validMonthsSet.has(monthStr)) {
                                delete appData.transferred.so[tabId][monthStr];
                            }
                        });
                    }
                });
            }

            // 5. Dọn rác transferred.tkPlan: Xóa trạng thái check của các dòng Kế hoạch TK đã bị xóa
            if (appData.transferred && appData.transferred.tkPlan) {
                const validTkIdsSet = new Set(appData.tkData.map(tk => tk.id));
                Object.keys(appData.transferred.tkPlan).forEach(planId => {
                    if (!validTkIdsSet.has(planId)) {
                        delete appData.transferred.tkPlan[planId];
                    }
                });
            }

            // Xóa trường tạm _sortValue nếu tồn tại từ dữ liệu cũ trước khi xuất JSON
            if (Array.isArray(appData.tkAccounts)) {
                appData.tkAccounts.forEach(acc => {
                    if ('_sortValue' in acc) delete acc._sortValue;
                });
            }

            // Chuẩn hóa cấu trúc ghi chú tháng trước khi xuất JSON
            appData.summaryNote = normalizeSummaryNote(appData.summaryNote);

            // Đóng gói và lưu JSON
            const jsonStr = JSON.stringify(appData, null, 2);
            const blob = new Blob([jsonStr], { type: "application/json" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = "quan_ly_thu_chi_data.json";
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        }

        function triggerLoad() {
            if (isSummaryNoteDiscardDialogOpen()) return;
            document.getElementById('file_loader').click();
        }

        function loadData(input) {
            const file = input.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = function (e) {
                try {
                    const data = JSON.parse(e.target.result);
                    restoreData(data);
                } catch (err) { alert("Lỗi cấu trúc file: " + err); }
                input.value = '';
            };
            reader.readAsText(file);
        }

        function restoreData(data) {
            if (data.tongDauVao !== undefined) appData.tongDauVao = data.tongDauVao;
            if (data.fixedCosts) appData.fixedCosts = data.fixedCosts;
            if (data.tkData) appData.tkData = data.tkData;
            if (data.soData) appData.soData = data.soData;
            if (data.manualDeficit) appData.manualDeficit = data.manualDeficit;

            // Phục hồi setting Auto Row và Splits và Lịch sử
            if (data.autoRowSettings) appData.autoRowSettings = data.autoRowSettings; else appData.autoRowSettings = {};
            if (data.soSplits) appData.soSplits = data.soSplits; else appData.soSplits = {};
            if (data.manualNav) appData.manualNav = data.manualNav; else appData.manualNav = {};
            if (data.manualThieuDau) appData.manualThieuDau = data.manualThieuDau; else appData.manualThieuDau = {};
            if (data.tkAccounts) appData.tkAccounts = data.tkAccounts; else appData.tkAccounts = [];
            if (data.transferred) appData.transferred = data.transferred; else appData.transferred = { so: {}, tkPlan: {} };
            if (data.historicalSoInterest) appData.historicalSoInterest = data.historicalSoInterest; else appData.historicalSoInterest = {};
            appData.summaryNote = normalizeSummaryNote(data.summaryNote);
            syncSummaryNoteInputsFromState();

            appData.isMergingTk = false; appData.mergeSelections = {}; // reset trạng thái merge
            fixedCostsDirty = true;
            for (const k in soTableDirty) delete soTableDirty[k];
            document.getElementById("so_container").innerHTML = '';
            const oldTabs = document.querySelectorAll("#tab_scroll_container button");
            oldTabs.forEach(t => t.remove());
            activeSoTabs = [];
            soTabCounter = 0;

            Object.keys(appData.soData).forEach(oldId => {
                const so = appData.soData[oldId];
                addNewSoTab(oldId, so, { skipSwitch: true, deferTableRender: true });
                const num = parseInt(oldId.replace('tab_so_', ''));
                if (num > soTabCounter) soTabCounter = num;
            });

            alert("Đã nạp dữ liệu thu chi thành công!");
            switchTab('summary');
        }

        // --- CÔNG CỤ TÍNH TOÁN NHANH ---
        function openCalcModal() {
            document.getElementById('calc_input').value = '';
            document.getElementById('calc_output').value = '';
            const totalEl = document.getElementById('calc_total_result');
            if (totalEl) totalEl.textContent = '';
            document.getElementById('calc_modal').style.display = 'flex';
        }

        function closeCalcModal() {
            document.getElementById('calc_modal').style.display = 'none';
            document.getElementById('calc_input').value = '';
            document.getElementById('calc_output').value = '';
            const totalEl = document.getElementById('calc_total_result');
            if (totalEl) totalEl.textContent = '';
        }

        function parseCalcLine(line) {
            if (!line || !line.trim()) return null;

            // Cắt bỏ hoàn toàn mọi nội dung từ dấu '(' trở về sau
            let cleanLine = line.split('(')[0].trim();

            let description = "";
            let value_str = "";

            // 1. Tìm vị trí của "Số tiền" hợp lệ đầu tiên để tách Tên và Chuỗi tính toán
            // Hỗ trợ nhận dạng: 391k, 100.000, 50000, 1.5tr
            let moneyPattern = /(?:^|\s|:|-)([+-]?\s*(?:\d+(?:[.,]\d+)*(?:k|tr)(?!\w)|\d{1,3}(?:\.\d{3})+(?!\d)|\d{4,}(?!\d)))/i;
            let match = cleanLine.match(moneyPattern);

            if (match) {
                // Mọi thứ trước số tiền là Tên, phần còn lại là Chuỗi tính toán
                description = cleanLine.substring(0, match.index).trim();
                value_str = cleanLine.substring(match.index).trim();
            } else {
                return null;
            }

            // 2. Trích xuất TUẦN TỰ các dấu phép toán (+, -) và các con số từ Chuỗi tính toán
            // Lọc bỏ hoàn toàn các chữ cái thừa xen giữa như "ship", "giảm giá"
            let tokenRegex = /([+-])|(\d+(?:[.,]\d+)*(?:k|tr)|\d{1,3}(?:\.\d{3})+|\d{4,})/gi;
            let tokens = value_str.match(tokenRegex);

            if (!tokens) return { desc: description, val: 0 };

            let total_val = 0;
            let currentSign = 1; // Dấu mặc định là cộng (+)

            // 3. Tính toán dồn
            for (let t of tokens) {
                let t_clean = t.trim();

                if (t_clean === '+') {
                    currentSign = 1;
                } else if (t_clean === '-') {
                    currentSign = -1;
                } else {
                    // Xử lý con số
                    // Chỉ xóa dấu chấm ngàn (theo sau bởi đúng 3 chữ số), giữ nguyên dấu chấm thập phân
                    let numStr = t_clean.replace(/\.(?=\d{3}(?!\d))/g, '');
                    numStr = numStr.replace(/,/g, '.'); // Chuẩn hóa dấu phẩy thập phân thành dấu chấm
                    let parseRegex = /([\d.]+)(k|tr)?/i;
                    let m = numStr.match(parseRegex);

                    if (m) {
                        let num = parseFloat(m[1]);
                        let unit = m[2] ? m[2].toLowerCase() : '';

                        if (unit === 'tr') {
                            num *= 1000000;
                        } else if (unit === 'k') {
                            num *= 1000;
                        }

                        total_val += num * currentSign;
                        currentSign = 1; // Reset lại thành dấu cộng cho số tiếp theo (nếu không có dấu -)
                    }
                }
            }

            return { desc: description, val: total_val };
        }

        function processCalculation() {
            let inputData = document.getElementById('calc_input').value;
            let lines = inputData.split('\n');
            let parsedItems = [];

            // Bước 1: Parse dữ liệu
            for (let l of lines) {
                let res = parseCalcLine(l);
                if (res) parsedItems.push(res);
            }

            // Bước 2: Chuẩn bị Output format
            let col_output = "";
            let calc_steps = [];
            let current_total = 0;

            for (let i = 0; i < parsedItems.length; i++) {
                let desc = parsedItems[i].desc;
                let val = parsedItems[i].val;
                let step_num = i + 1;

                // Chuẩn hóa format số hàng nghìn bằng dấu chấm
                let val_str = VN_NUMBER_FORMATTER.format(val).replace(/,/g, '.');
                col_output += `${desc}\t${val_str}\n`;

                // Build chuỗi log cộng dồn
                if (i === 0) {
                    current_total = val;
                    calc_steps.push(`${step_num}. ${desc}: ${val}`);
                } else {
                    let prev_total = current_total;
                    current_total += val;
                    calc_steps.push(`${step_num}. ${prev_total} + ${desc}: ${val} = ${current_total}`);
                }
            }

            // Bước 3: Build Final Text
            let final_total_str = VN_NUMBER_FORMATTER.format(current_total).replace(/,/g, '.');
            let calculation_output = calc_steps.join('\n');
            calculation_output += `\n\nTổng chi tiêu của đại ca là ${final_total_str} đồng ạ.`;

            let final_content = col_output + "\n" + calculation_output;

            // In ra Mutil-Text 2
            document.getElementById('calc_output').value = final_content;
            const totalEl = document.getElementById('calc_total_result');
            if (totalEl) totalEl.textContent = `${final_total_str} đồng`;
        }

        // --- INIT ---
        document.addEventListener('DOMContentLoaded', () => {
            addNewSoTab(null, null, { skipSwitch: true, deferTableRender: true });
            switchTab('summary');

            initTabScrollControls();

            initPwaServiceWorker();
        });

        let scheduleTabScrollUI = () => {};

        function initTabScrollControls() {
            const wrap = document.getElementById('tab_scroll_wrap');
            const slider = document.getElementById('tab_scroll_container');
            const prevBtn = document.getElementById('tab_scroll_prev');
            const nextBtn = document.getElementById('tab_scroll_next');
            if (!slider || !wrap || !prevBtn || !nextBtn) return;

            const DRAG_THRESHOLD = 5;
            const finePointerQuery = window.matchMedia('(hover: hover) and (pointer: fine)');
            let uiRafId = 0;
            let dragRafId = 0;
            let isPointerDown = false;
            let isDragging = false;
            let suppressNextClick = false;
            let clearSuppressTimer = 0;
            let activePointerId = null;
            let startX = 0;
            let startScrollLeft = 0;
            let pendingScrollLeft = 0;

            function updateTabScrollUI() {
                uiRafId = 0;
                const maxScroll = slider.scrollWidth - slider.clientWidth;
                const showArrows = finePointerQuery.matches && maxScroll > 1;
                wrap.classList.toggle('is-overflowing', showArrows);
                prevBtn.hidden = !showArrows;
                nextBtn.hidden = !showArrows;
                prevBtn.disabled = !showArrows || slider.scrollLeft <= 1;
                nextBtn.disabled = !showArrows || slider.scrollLeft >= maxScroll - 1;
            }

            scheduleTabScrollUI = () => {
                if (uiRafId) return;
                uiRafId = requestAnimationFrame(updateTabScrollUI);
            };

            function scrollByStep(direction) {
                const step = Math.max(150, Math.round(slider.clientWidth * 0.65));
                slider.scrollBy({ left: direction * step, behavior: 'smooth' });
            }

            prevBtn.addEventListener('click', () => scrollByStep(-1));
            nextBtn.addEventListener('click', () => scrollByStep(1));

            function applyPendingScroll() {
                dragRafId = 0;
                slider.scrollLeft = pendingScrollLeft;
            }

            function onPointerMove(e) {
                if (!isPointerDown || e.pointerId !== activePointerId) return;
                const dx = e.clientX - startX;
                if (!isDragging) {
                    if (Math.abs(dx) < DRAG_THRESHOLD) return;
                    isDragging = true;
                    suppressNextClick = true;
                    slider.classList.add('is-dragging');
                }
                e.preventDefault();
                pendingScrollLeft = startScrollLeft - dx;
                if (!dragRafId) {
                    dragRafId = requestAnimationFrame(applyPendingScroll);
                }
            }

            function stopDrag(flush) {
                if (!isPointerDown) return;
                isPointerDown = false;
                activePointerId = null;
                window.removeEventListener('pointermove', onPointerMove);
                window.removeEventListener('pointerup', onPointerUp);
                window.removeEventListener('pointercancel', onPointerCancel);
                window.removeEventListener('blur', onWindowBlur);
                if (dragRafId) {
                    cancelAnimationFrame(dragRafId);
                    dragRafId = 0;
                    if (flush && isDragging) {
                        slider.scrollLeft = pendingScrollLeft;
                    }
                }
                if (isDragging) {
                    isDragging = false;
                    slider.classList.remove('is-dragging');
                    clearTimeout(clearSuppressTimer);
                    clearSuppressTimer = setTimeout(() => {
                        suppressNextClick = false;
                    }, 0);
                }
            }

            function onPointerUp(e) {
                if (e.pointerId !== activePointerId) return;
                stopDrag(true);
            }

            function onPointerCancel(e) {
                if (e.pointerId !== activePointerId) return;
                stopDrag(false);
            }

            function onWindowBlur() {
                stopDrag(false);
            }

            slider.addEventListener('pointerdown', (e) => {
                if (e.pointerType !== 'mouse' || e.button !== 0 || e.isPrimary === false) return;
                if (e.target.closest('.close-tab-span')) return;
                if (slider.scrollWidth <= slider.clientWidth + 1) return;
                clearTimeout(clearSuppressTimer);
                suppressNextClick = false;
                isPointerDown = true;
                isDragging = false;
                activePointerId = e.pointerId;
                startX = e.clientX;
                startScrollLeft = slider.scrollLeft;
                pendingScrollLeft = startScrollLeft;
                window.addEventListener('pointermove', onPointerMove, { passive: false });
                window.addEventListener('pointerup', onPointerUp);
                window.addEventListener('pointercancel', onPointerCancel);
                window.addEventListener('blur', onWindowBlur);
            });

            slider.addEventListener('click', (e) => {
                if (!suppressNextClick) return;
                e.preventDefault();
                e.stopPropagation();
                clearTimeout(clearSuppressTimer);
                suppressNextClick = false;
            }, true);

            slider.addEventListener('dragstart', (e) => e.preventDefault());

            slider.addEventListener('wheel', (e) => {
                const maxScroll = slider.scrollWidth - slider.clientWidth;
                if (maxScroll <= 1) return;
                if (Math.abs(e.deltaY) <= Math.abs(e.deltaX) || e.deltaY === 0) return;
                const unit = e.deltaMode === 1 ? 32 : (e.deltaMode === 2 ? slider.clientWidth : 1);
                const delta = e.deltaY * unit;
                const canScroll = (delta < 0 && slider.scrollLeft > 0) || (delta > 0 && slider.scrollLeft < maxScroll - 1);
                if (!canScroll) return;
                e.preventDefault();
                slider.scrollLeft += delta;
            }, { passive: false });

            slider.addEventListener('scroll', scheduleTabScrollUI, { passive: true });

            if (typeof ResizeObserver === 'function') {
                const resizeObserver = new ResizeObserver(scheduleTabScrollUI);
                resizeObserver.observe(slider);
                resizeObserver.observe(wrap);
            } else {
                window.addEventListener('resize', scheduleTabScrollUI, { passive: true });
            }

            if (typeof MutationObserver === 'function') {
                const mutationObserver = new MutationObserver(scheduleTabScrollUI);
                mutationObserver.observe(slider, { childList: true });
            }

            if (typeof finePointerQuery.addEventListener === 'function') {
                finePointerQuery.addEventListener('change', scheduleTabScrollUI);
            } else if (typeof finePointerQuery.addListener === 'function') {
                finePointerQuery.addListener(scheduleTabScrollUI);
            }

            scheduleTabScrollUI();
        }

        function initPwaServiceWorker() {
            if (!('serviceWorker' in navigator)) return;

            const banner = document.getElementById('pwa_update_banner');
            const updateBtn = document.getElementById('pwa_update_now_btn');
            const laterBtn = document.getElementById('pwa_update_later_btn');
            const hadInitialController = Boolean(navigator.serviceWorker.controller);

            let waitingWorker = null;
            let dismissedWorker = null;
            let userTriggeredUpdate = false;
            let refreshing = false;

            function showUpdateBanner(worker) {
                if (!worker || worker === dismissedWorker) return;
                waitingWorker = worker;
                if (updateBtn) {
                    updateBtn.disabled = false;
                    updateBtn.textContent = 'Cập nhật ngay';
                }
                if (banner) {
                    banner.hidden = false;
                }
            }

            if (updateBtn) {
                updateBtn.addEventListener('click', () => {
                    if (!waitingWorker) return;
                    userTriggeredUpdate = true;
                    updateBtn.disabled = true;
                    updateBtn.textContent = 'Đang cập nhật...';
                    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
                });
            }

            if (laterBtn) {
                laterBtn.addEventListener('click', () => {
                    dismissedWorker = waitingWorker;
                    if (banner) {
                        banner.hidden = true;
                    }
                });
            }

            navigator.serviceWorker.addEventListener('controllerchange', () => {
                if (!hadInitialController && !userTriggeredUpdate) return;
                if (refreshing) return;
                refreshing = true;
                window.location.reload();
            });

            navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((registration) => {
                if (registration.waiting && navigator.serviceWorker.controller) {
                    showUpdateBanner(registration.waiting);
                }

                registration.addEventListener('updatefound', () => {
                    const newWorker = registration.installing;
                    if (!newWorker) return;
                    newWorker.addEventListener('statechange', () => {
                        if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                            showUpdateBanner(newWorker);
                        }
                    });
                });

                document.addEventListener('visibilitychange', () => {
                    if (document.visibilityState === 'visible' && navigator.onLine) {
                        registration.update().catch(() => {});
                    }
                });
            }).catch((err) => {
                console.warn('Service Worker registration failed:', err);
            });
        }

