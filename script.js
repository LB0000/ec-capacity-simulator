const PRINTER_PRICE = 3980000;

const products = [
  { id: "lyly-s", brand: "LYLY", name: "S", perCycle: 15, prepKey: "lylyPrepMinutes", printKey: "lylySPrintMinutes" },
  { id: "lyly-m", brand: "LYLY", name: "M", perCycle: 8, prepKey: "lylyPrepMinutes", printKey: "lylyOtherPrintMinutes" },
  { id: "lyly-block", brand: "LYLY", name: "ブロック", perCycle: 14, prepKey: "lylyPrepMinutes", printKey: "lylyOtherPrintMinutes" },
  { id: "lyly-clock", brand: "LYLY", name: "時計", perCycle: 14, prepKey: "lylyPrepMinutes", printKey: "lylyOtherPrintMinutes" },
  { id: "canvas-m", brand: "キャンバス", name: "M", perCycle: 3, prepKey: "canvasPrepMinutes", printKey: "canvasPrintMinutes" },
  { id: "canvas-l", brand: "キャンバス", name: "L", perCycle: 1, prepKey: "canvasPrepMinutes", printKey: "canvasPrintMinutes" },
];

const lylyBaseline = [
  { month: "2026年1月", total: 401, days: 31 },
  { month: "2026年2月", total: 405, days: 28 },
  { month: "2026年3月", total: 424, days: 31 },
  { month: "2026年4月", total: 402, days: 30 },
  { month: "2026年5月", total: 531, days: 31 },
  { month: "2026年6月", total: 279, days: 23 },
];

const state = {
  lastPair: {},
};

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

function integerValue(value) {
  return Math.max(0, Math.floor(Number(value || 0)));
}

function minuteValue(value) {
  return Math.max(0, Number(value || 0));
}

function minutes(value) {
  return integerValue(value) * 60;
}

function yen(value) {
  return new Intl.NumberFormat("ja-JP").format(value);
}

function formatMinutes(value) {
  const rounded = Math.round(value);
  if (rounded < 60) return `${rounded}分`;
  const hours = Math.floor(rounded / 60);
  const mins = rounded % 60;
  return mins ? `${hours}時間${mins}分` : `${hours}時間`;
}

function productById(id) {
  return products.find((product) => product.id === id);
}

function countFromShare(total, share) {
  return Math.round(total * share / 100);
}

function distribute(total, shares, ids) {
  const raw = ids.map((id) => ({ id, value: total * shares[id] / 100 }));
  const base = raw.map((item) => ({ ...item, count: Math.floor(item.value), fraction: item.value - Math.floor(item.value) }));
  let remaining = total - base.reduce((sum, item) => sum + item.count, 0);
  base.sort((a, b) => b.fraction - a.fraction).forEach((item) => {
    if (remaining > 0) {
      item.count += 1;
      remaining -= 1;
    }
  });
  return Object.fromEntries(base.map((item) => [item.id, item.count]));
}

function syncPair(changedId, otherId) {
  const changed = integerValue($(`#${changedId}`).value);
  const capped = Math.min(100, changed);
  $(`#${changedId}`).value = capped;
  $(`#${otherId}`).value = 100 - capped;
}

function syncGroup(changedId, ids) {
  const changedValue = Math.min(100, integerValue($(`#${changedId}`).value));
  $(`#${changedId}`).value = changedValue;
  const others = ids.filter((id) => id !== changedId);
  const remaining = 100 - changedValue;
  const previousOtherTotal = others.reduce((sum, id) => sum + integerValue($(`#${id}`).value), 0);
  const nextValues = others.map((id) => (
    previousOtherTotal ? remaining * integerValue($(`#${id}`).value) / previousOtherTotal : remaining / others.length
  ));
  const base = nextValues.map((value, index) => ({ index, value: Math.floor(value), fraction: value - Math.floor(value) }));
  let extra = remaining - base.reduce((sum, item) => sum + item.value, 0);
  base.sort((a, b) => b.fraction - a.fraction).forEach((item) => {
    if (extra > 0) {
      item.value += 1;
      extra -= 1;
    }
  });
  base.sort((a, b) => a.index - b.index).forEach((item, index) => {
    $(`#${others[index]}`).value = item.value;
  });
}

function getTimeSettings() {
  return {
    lylyPrepMinutes: minuteValue($("#lylyPrepMinutes").value),
    canvasPrepMinutes: minuteValue($("#canvasPrepMinutes").value),
    lylySPrintMinutes: minuteValue($("#lylySPrintMinutes").value),
    lylyOtherPrintMinutes: minuteValue($("#lylyOtherPrintMinutes").value),
    canvasPrintMinutes: minuteValue($("#canvasPrintMinutes").value),
    manualDataMinutes: minuteValue($("#manualDataMinutes").value),
    manualDeliveryMinutes: minuteValue($("#manualDeliveryMinutes").value),
    autoDataMinutes: minuteValue($("#autoDataMinutes").value),
    autoDownloadMinutes: minuteValue($("#autoDownloadMinutes").value),
    photoErrorMinutes: minuteValue($("#photoErrorMinutes").value),
    refixMinutes: minuteValue($("#refixMinutes").value),
    sortingMinutes: minuteValue($("#sortingMinutes").value),
    packingMinutes: minuteValue($("#packingMinutes").value),
    clockAssemblyMinutes: minuteValue($("#clockAssemblyMinutes").value),
    slipBaseMinutes: minuteValue($("#slipBaseMinutes").value),
    slipErrorMinutes: minuteValue($("#slipErrorMinutes").value),
    csvErrorMinutes: minuteValue($("#csvErrorMinutes").value),
  };
}

function getInputs() {
  const totalSales = integerValue($("#totalSales").value);
  const lylyShare = integerValue($("#lylyShare").value);
  const canvasShare = integerValue($("#canvasShare").value);
  const lylyCount = countFromShare(totalSales, lylyShare);
  const canvasCount = totalSales - lylyCount;

  const lylyShares = {
    "lyly-s": integerValue($("#lylySShare").value),
    "lyly-m": integerValue($("#lylyMShare").value),
    "lyly-block": integerValue($("#lylyBlockShare").value),
    "lyly-clock": integerValue($("#lylyClockShare").value),
  };
  const canvasShares = {
    "canvas-m": integerValue($("#canvasMShare").value),
    "canvas-l": integerValue($("#canvasLShare").value),
  };
  const lylyMix = distribute(lylyCount, lylyShares, ["lyly-s", "lyly-m", "lyly-block", "lyly-clock"]);
  const canvasMix = distribute(canvasCount, canvasShares, ["canvas-m", "canvas-l"]);
  const manualCount = countFromShare(lylyCount, integerValue($("#lylyManualShare").value));
  const autoCount = lylyCount - manualCount + canvasCount;

  return {
    totalSales,
    workMinutes: minutes($("#workHours").value),
    printers: Math.max(1, integerValue($("#printers").value)),
    nightMinutes: minutes($("#nightHours").value),
    nightPrinters: Math.max(1, integerValue($("#nightPrinters").value)),
    lylyShare,
    canvasShare,
    lylyCount,
    canvasCount,
    lylyMix,
    canvasMix,
    manualShare: integerValue($("#lylyManualShare").value),
    autoShare: integerValue($("#lylyAutoShare").value),
    manualCount,
    autoCount,
    photoErrors: integerValue($("#photoErrors").value),
    reFixes: integerValue($("#reFixes").value),
    shopifySlipErrors: integerValue($("#shopifySlipErrors").value),
    giftmallSlipErrors: integerValue($("#giftmallSlipErrors").value),
    csvErrors: integerValue($("#csvErrors").value),
    settings: getTimeSettings(),
  };
}

function cycleMinutes(product, printerCount, settings) {
  return settings[product.prepKey] * printerCount + settings[product.printKey];
}

function timeForCount(product, count, printerCount, settings) {
  const batchSize = product.perCycle * printerCount;
  const cycles = Math.ceil(count / batchSize);
  const cycle = cycleMinutes(product, printerCount, settings);
  return {
    cycles,
    minutes: cycle > 0 ? cycles * cycle : 0,
  };
}

function timeForMix(mix, printerCount, settings) {
  const rows = Object.entries(mix).map(([id, count]) => {
    const product = productById(id);
    return { product, count, ...timeForCount(product, count, printerCount, settings) };
  });
  return {
    rows,
    count: rows.reduce((sum, row) => sum + row.count, 0),
    cycles: rows.reduce((sum, row) => sum + row.cycles, 0),
    minutes: rows.reduce((sum, row) => sum + row.minutes, 0),
  };
}

function canvasCapacityForMix(availableMinutes, printerCount, mix, settings) {
  const desired = timeForMix(mix, printerCount, settings);
  if (desired.minutes <= availableMinutes) {
    return {
      total: desired.count,
      m: mix["canvas-m"] || 0,
      l: mix["canvas-l"] || 0,
      desiredTotal: desired.count,
      desiredMinutes: desired.minutes,
      usedMinutes: desired.minutes,
      shortage: 0,
      shortageMinutes: 0,
      fits: true,
    };
  }

  const totalDesired = Math.max(1, desired.count);
  const mMinutes = availableMinutes * ((mix["canvas-m"] || 0) / totalDesired);
  const lMinutes = availableMinutes * ((mix["canvas-l"] || 0) / totalDesired);
  const m = Math.min(capacityFor(productById("canvas-m"), mMinutes, printerCount, settings).count, mix["canvas-m"] || 0);
  const l = Math.min(capacityFor(productById("canvas-l"), lMinutes, printerCount, settings).count, mix["canvas-l"] || 0);
  return {
    total: m + l,
    m,
    l,
    desiredTotal: desired.count,
    desiredMinutes: desired.minutes,
    usedMinutes: availableMinutes,
    shortage: desired.count - (m + l),
    shortageMinutes: Math.max(0, desired.minutes - availableMinutes),
    fits: false,
  };
}

function capacityFor(product, availableMinutes, printerCount, settings) {
  const cycle = cycleMinutes(product, printerCount, settings);
  if (cycle <= 0) return { cycles: 0, count: 0, cycleMinutes: 0 };
  const cycles = Math.floor(availableMinutes / cycle);
  return { cycles, count: cycles * product.perCycle * printerCount, cycleMinutes: cycle };
}

function dataPrepMinutes(inputs) {
  const manual = inputs.manualCount * inputs.settings.manualDataMinutes + (inputs.manualCount > 0 ? inputs.settings.manualDeliveryMinutes : 0);
  const auto = inputs.autoCount * inputs.settings.autoDataMinutes + (inputs.autoCount > 0 ? inputs.settings.autoDownloadMinutes : 0);
  const photo = inputs.photoErrors * inputs.settings.photoErrorMinutes + inputs.reFixes * inputs.settings.refixMinutes;
  return { manual, auto, photo, total: manual + auto + photo };
}

function shippingMinutes(inputs) {
  const sorting = (inputs.totalSales / 30) * inputs.settings.sortingMinutes;
  const packing = (inputs.totalSales / 30) * inputs.settings.packingMinutes;
  const clockAssembly = ((inputs.lylyMix["lyly-clock"] || 0) / 10) * inputs.settings.clockAssemblyMinutes;
  const slips = inputs.settings.slipBaseMinutes
    + inputs.shopifySlipErrors * inputs.settings.slipErrorMinutes
    + inputs.giftmallSlipErrors * inputs.settings.slipErrorMinutes
    + inputs.csvErrors * inputs.settings.csvErrorMinutes;
  return { sorting, packing, clockAssembly, slips, total: sorting + packing + clockAssembly + slips };
}

function calculatePlan(inputs, mode) {
  const lyly = timeForMix(inputs.lylyMix, inputs.printers, inputs.settings);
  const prep = dataPrepMinutes(inputs);
  const shipping = shippingMinutes(inputs);
  const extra = mode === "full" ? prep.total + shipping.total : 0;
  const available = Math.max(0, inputs.workMinutes - lyly.minutes - extra);
  const canvas = canvasCapacityForMix(available, inputs.printers, inputs.canvasMix, inputs.settings);
  const nightCanvas = canvasCapacityForMix(inputs.nightMinutes, inputs.nightPrinters, inputs.canvasMix, inputs.settings);
  const used = lyly.minutes + extra + canvas.usedMinutes;
  const usage = inputs.workMinutes ? Math.round((used / inputs.workMinutes) * 100) : 0;
  const spare = inputs.workMinutes - lyly.minutes - extra - canvas.desiredMinutes;

  return { lyly, prep, shipping, available, canvas, nightCanvas, usage, spare };
}

function statusText(plan) {
  if (plan.canvas.desiredTotal === 0) return "キャンバス未入力";
  if (plan.canvas.fits) return `OK / 余裕 ${formatMinutes(Math.max(0, plan.spare))}`;
  return `不足 ${plan.canvas.shortage}枚・${formatMinutes(plan.canvas.shortageMinutes)}`;
}

function renderCards(inputs) {
  const printOnly = calculatePlan(inputs, "print");
  const full = calculatePlan(inputs, "full");
  renderResultCard("printOnly", printOnly, inputs);
  renderResultCard("fullWork", full, inputs);
}

function renderResultCard(prefix, plan, inputs) {
  const card = $(`#${prefix}Card`);
  card.classList.toggle("is-ok", plan.canvas.fits);
  card.classList.toggle("is-short", !plan.canvas.fits);
  $(`#${prefix}Count`).textContent = `${plan.canvas.total}枚`;
  $(`#${prefix}Status`).textContent = statusText(plan);
  $(`#${prefix}Usage`).textContent = `${Math.min(999, Math.max(0, plan.usage))}%`;
  $(`#${prefix}Delta`).textContent = plan.canvas.fits ? `+${formatMinutes(Math.max(0, plan.spare))}` : `-${formatMinutes(plan.canvas.shortageMinutes)}`;
  $(`#${prefix}Night`).textContent = inputs.nightMinutes > 0 ? `夜勤追加 ${plan.nightCanvas.total}枚` : "夜勤追加 0枚";
}

function renderInputs(inputs) {
  $("#headerHours").textContent = `${inputs.workMinutes / 60}時間`;
  $("#headerPrinters").textContent = `${inputs.printers}台`;
  $("#headerNight").textContent = inputs.nightMinutes > 0 ? `${inputs.nightMinutes / 60}時間` : "なし";
  const extraPrinters = Math.max(0, inputs.printers - 2);
  $("#printerCost").textContent = extraPrinters ? `+¥${yen(extraPrinters * PRINTER_PRICE)}` : "";

  $("#lylyShareCount").textContent = `${inputs.lylyCount}件`;
  $("#canvasShareCount").textContent = `${inputs.canvasCount}枚`;
  $("#lylyManualCount").textContent = `${inputs.manualCount}件`;
  $("#lylyAutoCount").textContent = `${inputs.lylyCount - inputs.manualCount}件`;

  $("#lylySCount").textContent = `${inputs.lylyMix["lyly-s"]}件`;
  $("#lylyMCount").textContent = `${inputs.lylyMix["lyly-m"]}件`;
  $("#lylyBlockCount").textContent = `${inputs.lylyMix["lyly-block"]}件`;
  $("#lylyClockCount").textContent = `${inputs.lylyMix["lyly-clock"]}件`;
  $("#canvasMCount").textContent = `${inputs.canvasMix["canvas-m"]}枚`;
  $("#canvasLCount").textContent = `${inputs.canvasMix["canvas-l"]}枚`;
}

function renderDetails(inputs) {
  const prep = dataPrepMinutes(inputs);
  const shipping = shippingMinutes(inputs);
  $("#detailSummary").innerHTML = `
    <div><span>手動データ</span><strong>${formatMinutes(prep.manual)}</strong></div>
    <div><span>自動データ</span><strong>${formatMinutes(prep.auto)}</strong></div>
    <div><span>写真エラー</span><strong>${formatMinutes(prep.photo)}</strong></div>
    <div><span>仕分け/梱包</span><strong>${formatMinutes(shipping.sorting + shipping.packing)}</strong></div>
    <div><span>時計組み立て</span><strong>${formatMinutes(shipping.clockAssembly)}</strong></div>
    <div><span>送り状</span><strong>${formatMinutes(shipping.slips)}</strong></div>
  `;
}

function renderBaseline() {
  const total = lylyBaseline.slice(0, 5).reduce((sum, month) => sum + month.total, 0);
  const days = lylyBaseline.slice(0, 5).reduce((sum, month) => sum + month.days, 0);
  const cards = [
    { label: "通常期目安", value: `${Math.round(total / days)}件/日` },
    { label: "繁盛期目安", value: "50件/日" },
    ...lylyBaseline.map((month) => ({ label: month.month, value: `${Math.round(month.total / month.days)}件/日` })),
  ];
  $("#baselineRows").innerHTML = cards.map((card) => `
    <div class="baseline-item"><span>${card.label}</span><strong>${card.value}</strong></div>
  `).join("");
}

function renderProductRows(inputs) {
  $("#productRows").innerHTML = products.map((product) => {
    const day = capacityFor(product, inputs.workMinutes, inputs.printers, inputs.settings);
    const night = capacityFor(product, inputs.nightMinutes, inputs.nightPrinters, inputs.settings);
    return `
      <tr>
        <td>${product.brand} ${product.name}</td>
        <td>${product.perCycle}件</td>
        <td>${product.perCycle * inputs.printers}件</td>
        <td>${formatMinutes(day.cycleMinutes)}</td>
        <td>${day.count}件</td>
        <td>${day.count + night.count}件</td>
      </tr>
    `;
  }).join("");
}

function renderBreakdown(inputs) {
  const print = calculatePlan(inputs, "print");
  const full = calculatePlan(inputs, "full");
  const rows = [
    ["LYLY印刷枠", print.lyly.minutes],
    ["キャンバス希望印刷枠", print.canvas.desiredMinutes],
    ["データ作成", full.prep.total],
    ["発送作業", full.shipping.total],
  ];
  $("#breakdown").innerHTML = rows.map(([label, value]) => `
    <div class="breakdown-item">
      <div><span>${label}</span><strong>${formatMinutes(value)}</strong></div>
      <div class="bar"><span style="width:${Math.min(100, Math.round(value / inputs.workMinutes * 100))}%"></span></div>
    </div>
  `).join("");
}

function render() {
  const inputs = getInputs();
  renderInputs(inputs);
  renderCards(inputs);
  renderDetails(inputs);
  renderBaseline();
  renderProductRows(inputs);
  renderBreakdown(inputs);
}

[
  ["lylyShare", "canvasShare"],
  ["canvasShare", "lylyShare"],
  ["lylyManualShare", "lylyAutoShare"],
  ["lylyAutoShare", "lylyManualShare"],
].forEach(([id, otherId]) => {
  $(`#${id}`).dataset.bound = "true";
  $(`#${id}`).addEventListener("input", () => {
    syncPair(id, otherId);
    render();
  });
});

["lylySShare", "lylyMShare", "lylyBlockShare", "lylyClockShare"].forEach((id) => {
  $(`#${id}`).dataset.bound = "true";
  $(`#${id}`).addEventListener("input", () => {
    syncGroup(id, ["lylySShare", "lylyMShare", "lylyBlockShare", "lylyClockShare"]);
    render();
  });
});

["canvasMShare", "canvasLShare"].forEach((id) => {
  $(`#${id}`).dataset.bound = "true";
  $(`#${id}`).addEventListener("input", () => {
    syncPair(id, id === "canvasMShare" ? "canvasLShare" : "canvasMShare");
    render();
  });
});

$$("input").forEach((input) => {
  if (!input.dataset.bound) {
    input.dataset.bound = "true";
    input.addEventListener("input", render);
  }
});

$$("[data-preset]").forEach((button) => {
  button.addEventListener("click", () => {
    $$("[data-preset]").forEach((item) => item.classList.toggle("is-active", item === button));
    $("#totalSales").value = button.dataset.preset === "busy" ? 50 : 20;
    $("#lylyShare").value = button.dataset.preset === "busy" ? 100 : 70;
    $("#canvasShare").value = button.dataset.preset === "busy" ? 0 : 30;
    render();
  });
});

render();
