const stateKey = "commercialLoanCalculatorStateV3";

const form = document.querySelector("#loanForm");
const amountWanInput = document.querySelector("#amountWan");
const termYearsInput = document.querySelector("#termYears");
const annualRateInput = document.querySelector("#annualRate");
const firstPaymentDateInput = document.querySelector("#firstPaymentDate");
const formError = document.querySelector("#formError");
const scheduleBody = document.querySelector("#scheduleBody");
const resultRate = document.querySelector("#resultRate");
const resultInterest = document.querySelector("#resultInterest");
const resultTotal = document.querySelector("#resultTotal");
const resultPayment = document.querySelector("#resultPayment");
const clearButton = document.querySelector("#clearButton");
const exportCsvButton = document.querySelector("#exportCsvButton");
const exportImageButton = document.querySelector("#exportImageButton");
const toast = document.querySelector("#toast");

let currentResult = null;
let toastTimer = 0;

const methodLabels = {
  equalInstallment: "等额本息",
  equalPrincipal: "等额本金",
};

const defaultValues = {
  amountWan: "35.9",
  termYears: "5",
  annualRate: "6",
  method: "equalInstallment",
};

const moneyFormatter = new Intl.NumberFormat("zh-CN", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function round2(value) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function formatMoney(value) {
  return moneyFormatter.format(round2(value));
}

function parseNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : NaN;
}

function getSelectedMethod() {
  return document.querySelector('input[name="method"]:checked')?.value || "equalInstallment";
}

function setSelectedMethod(method) {
  const radio = document.querySelector(`input[name="method"][value="${method}"]`);
  if (radio) {
    radio.checked = true;
  }
}

function getBeijingToday() {
  const parts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const year = parts.find((part) => part.type === "year")?.value;
  const month = parts.find((part) => part.type === "month")?.value;
  const day = parts.find((part) => part.type === "day")?.value;
  return `${year}-${month}-${day}`;
}

function parsePaymentDate(value) {
  const match = String(value).trim().match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxDay = daysInMonth(year, month);
  if (
    !Number.isInteger(year)
    || !Number.isInteger(month)
    || !Number.isInteger(day)
    || month < 1
    || month > 12
    || day < 1
    || day > maxDay
  ) {
    return null;
  }

  return { year, month, day };
}

function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

function formatPaymentDate(date) {
  return `${date.year}年${String(date.month).padStart(2, "0")}月${String(date.day).padStart(2, "0")}日`;
}

function addPaymentMonths(start, offset) {
  const monthIndex = start.month - 1 + offset;
  const date = {
    year: start.year + Math.floor(monthIndex / 12),
    month: (monthIndex % 12) + 1,
  };
  date.day = Math.min(start.day, daysInMonth(date.year, date.month));
  return date;
}

function getInputs() {
  const amountWan = parseNumber(amountWanInput.value);
  const termYears = parseNumber(termYearsInput.value);
  const annualRate = parseNumber(annualRateInput.value);
  const firstPaymentDate = parsePaymentDate(firstPaymentDateInput.value);
  const method = getSelectedMethod();

  return {
    amountWan,
    amount: amountWan * 10000,
    termYears,
    periods: termYears * 12,
    annualRate,
    effectiveAnnualRate: annualRate,
    firstPaymentDate,
    method,
  };
}

function validateInputs(inputs) {
  if (!Number.isFinite(inputs.amountWan) || inputs.amountWan <= 0) {
    return "请输入大于 0 的贷款金额。";
  }

  if (!Number.isFinite(inputs.termYears) || inputs.termYears <= 0) {
    return "请输入大于 0 的贷款期限。";
  }

  if (!Number.isInteger(inputs.periods) || inputs.periods <= 0) {
    return "贷款期限需要换算为完整月份。";
  }

  if (!Number.isFinite(inputs.annualRate) || inputs.annualRate < 0) {
    return "请输入不小于 0 的贷款利率。";
  }

  if (!inputs.firstPaymentDate) {
    return "请选择正确的首次还款日期。";
  }

  if (!methodLabels[inputs.method]) {
    return "请选择还款方式。";
  }

  return "";
}

function calculateEqualInstallment(inputs) {
  const rows = [];
  const monthlyRate = inputs.effectiveAnnualRate / 100 / 12;
  const rawPayment = monthlyRate === 0
    ? inputs.amount / inputs.periods
    : inputs.amount * monthlyRate * ((1 + monthlyRate) ** inputs.periods) / (((1 + monthlyRate) ** inputs.periods) - 1);
  let rawRemaining = inputs.amount;

  for (let period = 1; period <= inputs.periods; period += 1) {
    const date = addPaymentMonths(inputs.firstPaymentDate, period - 1);
    const rawInterest = rawRemaining * monthlyRate;
    const rawPrincipal = rawPayment - rawInterest;
    rawRemaining -= rawPrincipal;

    if (period === inputs.periods || Math.abs(rawRemaining) < 0.005) {
      rawRemaining = 0;
    }

    rows.push({
      period,
      date,
      label: `第${period}期[${formatPaymentDate(date)}]`,
      payment: round2(rawPayment),
      principal: round2(rawPrincipal),
      interest: round2(rawInterest),
      remaining: Math.max(0, round2(rawRemaining)),
    });
  }

  const totalPayment = round2(rows[0].payment * inputs.periods);
  const totalPrincipal = round2(inputs.amount);
  const totalInterest = round2(totalPayment - totalPrincipal);

  return {
    rows,
    summaryPayment: rows[0].payment,
    totalPayment,
    totalPrincipal,
    totalInterest,
  };
}

function calculateEqualPrincipal(inputs) {
  const rows = [];
  const monthlyRate = inputs.effectiveAnnualRate / 100 / 12;
  const rawPrincipalBase = inputs.amount / inputs.periods;
  let rawRemaining = inputs.amount;

  for (let period = 1; period <= inputs.periods; period += 1) {
    const date = addPaymentMonths(inputs.firstPaymentDate, period - 1);
    const rawInterest = rawRemaining * monthlyRate;
    const rawPrincipal = period === inputs.periods ? rawRemaining : rawPrincipalBase;
    const rawPayment = rawPrincipal + rawInterest;
    rawRemaining -= rawPrincipal;

    if (period === inputs.periods || Math.abs(rawRemaining) < 0.005) {
      rawRemaining = 0;
    }

    rows.push({
      period,
      date,
      label: `第${period}期[${formatPaymentDate(date)}]`,
      payment: round2(rawPayment),
      principal: round2(rawPrincipal),
      interest: round2(rawInterest),
      remaining: Math.max(0, round2(rawRemaining)),
    });
  }

  const totalInterest = round2(rows.reduce((sum, row) => sum + row.interest, 0));
  const totalPrincipal = round2(inputs.amount);
  const totalPayment = round2(totalPrincipal + totalInterest);

  return {
    rows,
    summaryPayment: rows[0]?.payment || 0,
    totalPayment,
    totalPrincipal,
    totalInterest,
  };
}

function calculate(inputs) {
  const calculated = inputs.method === "equalPrincipal"
    ? calculateEqualPrincipal(inputs)
    : calculateEqualInstallment(inputs);

  return {
    inputs,
    ...calculated,
  };
}

function renderEmpty(message = "请输入贷款信息后计算。") {
  currentResult = null;
  resultRate.textContent = "--";
  resultInterest.textContent = "--";
  resultTotal.textContent = "--";
  resultPayment.textContent = "--";
  scheduleBody.innerHTML = `<tr class="empty-row"><td colspan="4">${message}</td></tr>`;
  exportCsvButton.disabled = true;
  exportImageButton.disabled = true;
}

function renderResult(result) {
  currentResult = result;
  resultRate.textContent = result.inputs.effectiveAnnualRate.toFixed(2);
  resultInterest.textContent = formatMoney(result.totalInterest);
  resultTotal.textContent = formatMoney(result.totalPayment);
  resultPayment.textContent = formatMoney(result.summaryPayment);
  scheduleBody.innerHTML = result.rows.map((row) => `
    <tr>
      <td>${row.label}</td>
      <td>${formatMoney(row.principal)}</td>
      <td>${formatMoney(row.interest)}</td>
      <td>${formatMoney(row.remaining)}</td>
    </tr>
  `).join("");
  exportCsvButton.disabled = false;
  exportImageButton.disabled = false;
}

function saveState() {
  const state = {
    amountWan: amountWanInput.value,
    termYears: termYearsInput.value,
    annualRate: annualRateInput.value,
    firstPaymentDate: firstPaymentDateInput.value,
    method: getSelectedMethod(),
  };

  localStorage.setItem(stateKey, JSON.stringify(state));
}

function loadState() {
  try {
    const state = JSON.parse(localStorage.getItem(stateKey));
    if (!state) {
      return;
    }

    amountWanInput.value = state.amountWan ?? amountWanInput.value;
    termYearsInput.value = state.termYears ?? termYearsInput.value;
    annualRateInput.value = state.annualRate ?? annualRateInput.value;
    firstPaymentDateInput.value = state.firstPaymentDate ?? firstPaymentDateInput.value;
    setSelectedMethod(state.method || "equalInstallment");
  } catch {
    localStorage.removeItem(stateKey);
  }
}

function resetDefaults() {
  amountWanInput.value = defaultValues.amountWan;
  termYearsInput.value = defaultValues.termYears;
  annualRateInput.value = defaultValues.annualRate;
  firstPaymentDateInput.value = getBeijingToday();
  setSelectedMethod(defaultValues.method);
}

function updateCalculation() {
  const inputs = getInputs();
  const error = validateInputs(inputs);

  saveState();

  if (error) {
    formError.textContent = error;
    renderEmpty("请完善贷款信息。");
    return false;
  }

  formError.textContent = "";
  renderResult(calculate(inputs));
  return true;
}

function resetAll() {
  amountWanInput.value = "";
  termYearsInput.value = "";
  annualRateInput.value = "";
  firstPaymentDateInput.value = "";
  setSelectedMethod(defaultValues.method);
  formError.textContent = "";
  localStorage.removeItem(stateKey);
  renderEmpty();
  amountWanInput.focus();
}

function showToast(message) {
  window.clearTimeout(toastTimer);
  toast.textContent = message;
  toast.classList.add("show");
  toastTimer = window.setTimeout(() => {
    toast.classList.remove("show");
  }, 1800);
}

function csvEscape(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function getExportRows(result) {
  return [
    ["期次", "还款金额(元)", "还款本金(元)", "还款利息(元)", "剩余本金(元)"],
    [
      "合计",
      result.totalPayment.toFixed(2),
      result.totalPrincipal.toFixed(2),
      result.totalInterest.toFixed(2),
      "0.00",
    ],
    ...result.rows.map((row) => [
      row.label,
      row.payment.toFixed(2),
      row.principal.toFixed(2),
      row.interest.toFixed(2),
      row.remaining.toFixed(2),
    ]),
  ];
}

function buildCsv(result) {
  const inputs = result.inputs;
  const lines = [
    ["还款计划表"],
    ["贷款年利率(%)", inputs.effectiveAnnualRate.toFixed(2)],
    ["贷款金额(元)", inputs.amount.toFixed(2)],
    ["贷款期数", inputs.periods],
    ["还款方式", methodLabels[inputs.method]],
    ["首次还款日期", formatPaymentDate(inputs.firstPaymentDate)],
    [],
    ...getExportRows(result),
  ];

  return lines.map((row) => row.map(csvEscape).join(",")).join("\r\n");
}

function downloadCsv() {
  if (!currentResult && !updateCalculation()) {
    return;
  }

  const csv = `\uFEFF${buildCsv(currentResult)}`;
  const link = document.createElement("a");
  let url = "";

  if (typeof Blob === "function" && typeof URL.createObjectURL === "function") {
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    url = URL.createObjectURL(blob);
    link.href = url;
  } else {
    link.href = `data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`;
  }

  link.download = "还款计划表.csv";
  document.body.appendChild(link);
  link.click();
  link.remove();

  if (url) {
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  showToast("CSV已导出");
}

function drawText(ctx, text, x, y, options = {}) {
  const {
    align = "left",
    baseline = "top",
    font = "24px Microsoft YaHei, PingFang SC, Arial",
    color = "#111",
  } = options;

  ctx.font = font;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = baseline;
  ctx.fillText(text, x, y);
}

function createPlanCanvas(result) {
  const width = 1200;
  const marginX = 78;
  const contentWidth = width - marginX * 2;
  const rowHeight = 56;
  const headerTop = 58;
  const tableTop = 350;
  const tableHeaderHeight = 68;
  const bottomPad = 70;
  const exportRows = getExportRows(result);
  const height = tableTop + tableHeaderHeight + rowHeight * exportRows.length + bottomPad;
  const canvas = document.createElement("canvas");
  const ctx = canvas.getContext("2d");
  const cols = [
    { label: "期次[还款日期]", width: 300, align: "left" },
    { label: "还款金额\n(元)", width: 190, align: "right" },
    { label: "还款本金\n(元)", width: 190, align: "right" },
    { label: "还款利息\n(元)", width: 180, align: "right" },
    { label: "剩余本金\n(元)", width: 220, align: "right" },
  ];
  const scale = contentWidth / cols.reduce((sum, col) => sum + col.width, 0);
  const widths = cols.map((col) => Math.round(col.width * scale));
  widths[widths.length - 1] += contentWidth - widths.reduce((sum, value) => sum + value, 0);
  const xs = [marginX];

  for (let index = 0; index < widths.length - 1; index += 1) {
    xs.push(xs[index] + widths[index]);
  }

  canvas.width = width;
  canvas.height = height;

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);

  drawText(ctx, "还款计划表", width / 2, headerTop, {
    align: "center",
    font: "38px Microsoft YaHei, PingFang SC, Arial",
  });

  const inputs = result.inputs;
  const infoLines = [
    `贷款年利率： ${inputs.effectiveAnnualRate.toFixed(2)}%`,
    `贷款金额： ${formatMoney(inputs.amount)} 元    贷款期数： ${inputs.periods} 期`,
    `还款方式： ${methodLabels[inputs.method]}    首次还款日期： ${formatPaymentDate(inputs.firstPaymentDate)}`,
    `合计： 还款金额 ${formatMoney(result.totalPayment)} 元    本金 ${formatMoney(result.totalPrincipal)} 元    利息 ${formatMoney(result.totalInterest)} 元`,
  ];

  let infoY = 138;
  infoLines.forEach((line) => {
    drawText(ctx, line, marginX, infoY, {
      font: "25px Microsoft YaHei, PingFang SC, Arial",
    });
    infoY += 48;
  });

  const x0 = marginX;
  const x1 = marginX + contentWidth;
  const y0 = tableTop;
  const lineColor = "#333";

  ctx.strokeStyle = lineColor;
  ctx.lineWidth = 1;
  ctx.strokeRect(x0, y0, contentWidth, tableHeaderHeight);

  cols.forEach((col, index) => {
    const x = xs[index];
    const w = widths[index];
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x, y0 + tableHeaderHeight + rowHeight * exportRows.length);
    ctx.stroke();

    const parts = col.label.split("\n");
    const startY = y0 + (tableHeaderHeight - parts.length * 24) / 2;
    parts.forEach((part, partIndex) => {
      drawText(ctx, part, x + w / 2, startY + partIndex * 24, {
        align: "center",
        font: "700 20px Microsoft YaHei, PingFang SC, Arial",
      });
    });
  });

  ctx.beginPath();
  ctx.moveTo(x1, y0);
  ctx.lineTo(x1, y0 + tableHeaderHeight + rowHeight * exportRows.length);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(x0, y0 + tableHeaderHeight);
  ctx.lineTo(x1, y0 + tableHeaderHeight);
  ctx.stroke();

  exportRows.forEach((row, rowIndex) => {
    const y = y0 + tableHeaderHeight + rowIndex * rowHeight;
    if (rowIndex % 2 === 1) {
      ctx.fillStyle = "#f2f2f2";
      ctx.fillRect(x0, y, contentWidth, rowHeight);
    }

    ctx.strokeStyle = lineColor;
    ctx.beginPath();
    ctx.moveTo(x0, y);
    ctx.lineTo(x1, y);
    ctx.stroke();

    row.forEach((cell, colIndex) => {
      const x = xs[colIndex];
      const w = widths[colIndex];
      const align = cols[colIndex].align;
      const textX = align === "left" ? x + 14 : x + w - 14;
      drawText(ctx, cell, textX, y + rowHeight / 2, {
        align,
        baseline: "middle",
        font: "19px Microsoft YaHei, PingFang SC, Arial",
      });
    });
  });

  const bottomY = y0 + tableHeaderHeight + rowHeight * exportRows.length;
  ctx.beginPath();
  ctx.moveTo(x0, bottomY);
  ctx.lineTo(x1, bottomY);
  ctx.stroke();

  return canvas;
}

function downloadLongImage() {
  if (!currentResult && !updateCalculation()) {
    return;
  }

  const canvas = createPlanCanvas(currentResult);
  const download = (href) => {
    const link = document.createElement("a");
    link.href = href;
    link.download = "还款计划表.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  if (canvas.toBlob && typeof URL.createObjectURL === "function") {
    canvas.toBlob((blob) => {
      if (!blob) {
        download(canvas.toDataURL("image/png"));
        showToast("长图已导出");
        return;
      }

      const url = URL.createObjectURL(blob);
      download(url);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast("长图已导出");
    }, "image/png");
    return;
  }

  download(canvas.toDataURL("image/png"));
  showToast("长图已导出");
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  updateCalculation();
});

form.addEventListener("input", updateCalculation);
form.addEventListener("change", updateCalculation);
clearButton.addEventListener("click", resetAll);
exportCsvButton.addEventListener("click", downloadCsv);
exportImageButton.addEventListener("click", downloadLongImage);

if ("serviceWorker" in navigator && location.protocol !== "file:") {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./service-worker.js");
  });
}

firstPaymentDateInput.value = getBeijingToday();
loadState();
updateCalculation();
