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

// === 計算モデル（2026-06-27改訂）======================================
// 確定前提（代表ゴールシーク）:
//  - 作業者は1人。段取り・データ作成・梱包・発送をすべて1人で直列に行う。
//  - 印刷機が刷っている間、人は手が空く（印刷＝機械時間、人は並列で別作業可）。
//  - 2台は別商品を同時に刷れる（機械作業は2台に分散＝並列）。
// よって「機械の時間」と「人の時間」を別リソースとして持ち、両方が
// 実働時間(workMinutes)に収まるかで可否を判定する。律速はその高い方。
//  - machineBlock = 段取り(機械占有:パネル置き/VersaWorks入力等) + 印刷
//      → 2台並列なので makespan = 総機械作業 ÷ 台数（1サイクル未満には割れない）
//  - 人の時間 = 段取り(人の手) + データ作成 + 発送作業
//      （段取りは機械占有と人作業の両方に現れる＝同一イベントが両リソースを占有）
// 近似: 段取りは1人が捌くため、機械稼働率が高いと段取り待ちが起こりうる。
//       機械に余裕がある通常域では成立。機械律速に近づいたら注記で警告。
// =====================================================================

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

// --- リソース別の所要時間 -------------------------------------------

function cyclesFor(count, perCycle) {
  if (perCycle <= 0) return 0;
  return Math.ceil(count / perCycle);
}

// 機械が占有される時間（段取り＝機械での設定 ＋ 印刷）。1台ぶん。
function machineBlock(product, settings) {
  return settings[product.prepKey] + settings[product.printKey];
}

// 段取りのうち人が手を動かす時間（＝段取り時間。印刷本番は人は不要）。
function prepLabor(product, settings) {
  return settings[product.prepKey];
}

// mix（id→件数）の総機械作業時間と、最大1サイクルブロック。
function mixMachineMinutes(mix, settings) {
  let total = 0;
  let maxBlock = 0;
  Object.entries(mix).forEach(([id, count]) => {
    if (!count) return;
    const product = productById(id);
    const block = machineBlock(product, settings);
    total += cyclesFor(count, product.perCycle) * block;
    if (block > maxBlock) maxBlock = block;
  });
  return { total, maxBlock };
}

// mix の段取り（人の手）合計時間。
function mixPrepLabor(mix, settings) {
  let total = 0;
  Object.entries(mix).forEach(([id, count]) => {
    if (!count) return;
    const product = productById(id);
    total += cyclesFor(count, product.perCycle) * prepLabor(product, settings);
  });
  return total;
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

// 1日の機械単独上限（参考用・商品別表）。1台あたり。
function capacityFor(product, availableMinutes, settings) {
  const block = machineBlock(product, settings);
  if (block <= 0) return { cycles: 0, count: 0, cycleMinutes: 0 };
  const cycles = Math.floor(availableMinutes / block);
  return { cycles, count: cycles * product.perCycle, cycleMinutes: block };
}

// 余力をキャンバス1枚あたりの限界時間で枚数換算する。
function marginalCanvasPerPiece(inputs) {
  const canvas = productById("canvas-m");
  const machinePerPiece = machineBlock(canvas, inputs.settings) / canvas.perCycle / inputs.printers;
  const prepPerPiece = prepLabor(canvas, inputs.settings) / canvas.perCycle;
  const dataPerPiece = inputs.settings.autoDataMinutes; // キャンバスは自動データ扱い
  const shipPerPiece = (inputs.settings.sortingMinutes + inputs.settings.packingMinutes) / 30;
  return {
    machine: machinePerPiece,
    human: prepPerPiece + dataPerPiece + shipPerPiece,
  };
}

function calculatePlan(inputs) {
  const allMix = { ...inputs.lylyMix, ...inputs.canvasMix };

  // 機械（2台並列）
  const machine = mixMachineMinutes(allMix, inputs.settings);
  const machineMakespan = Math.max(machine.total / inputs.printers, machine.maxBlock);

  // 人（1人・直列）
  const prepLaborMin = mixPrepLabor(allMix, inputs.settings);
  const prep = dataPrepMinutes(inputs);
  const shipping = shippingMinutes(inputs);
  const humanMinutes = prepLaborMin + prep.total + shipping.total;

  const machineUsage = inputs.workMinutes ? machineMakespan / inputs.workMinutes : 0;
  const humanUsage = inputs.workMinutes ? humanMinutes / inputs.workMinutes : 0;
  const binding = machineMakespan >= humanMinutes ? "machine" : "human";
  const machineFits = machineMakespan <= inputs.workMinutes;
  const humanFits = humanMinutes <= inputs.workMinutes;
  const feasible = machineFits && humanFits;

  const spareMachine = inputs.workMinutes - machineMakespan;
  const spareHuman = inputs.workMinutes - humanMinutes;

  // 余力 → 追加で刷れるキャンバス枚数（律速側で頭打ち）
  const per = marginalCanvasPerPiece(inputs);
  const addByMachine = per.machine > 0 ? Math.floor(Math.max(0, spareMachine) / per.machine) : Infinity;
  const addByHuman = per.human > 0 ? Math.floor(Math.max(0, spareHuman) / per.human) : Infinity;
  const addableCanvas = feasible ? Math.max(0, Math.min(addByMachine, addByHuman)) : 0;

  // 夜勤（機械のみ・段取り済み前提）の追加キャンバス印刷上限（参考）
  const nightBlock = machineBlock(productById("canvas-m"), inputs.settings);
  const nightCanvas = nightBlock > 0
    ? Math.floor(inputs.nightMinutes / nightBlock) * productById("canvas-m").perCycle * inputs.nightPrinters
    : 0;

  return {
    machine,
    machineMakespan,
    machineUsage,
    machineFits,
    spareMachine,
    prepLaborMin,
    prep,
    shipping,
    humanMinutes,
    humanUsage,
    humanFits,
    spareHuman,
    binding,
    feasible,
    addableCanvas,
    nightCanvas,
  };
}

// --- 描画 ------------------------------------------------------------

function renderVerdict(plan) {
  const banner = $("#verdictBanner");
  if (!banner) return;
  const bindUsage = Math.round((plan.binding === "machine" ? plan.machineUsage : plan.humanUsage) * 100);
  const bindName = plan.binding === "machine" ? "印刷機" : "人(1人)";
  banner.classList.toggle("is-ok", plan.feasible);
  banner.classList.toggle("is-short", !plan.feasible);
  if (plan.feasible) {
    banner.textContent = `この配分は1日に収まります。ボトルネックは ${bindName}（使用率 ${bindUsage}%）。`;
  } else {
    const over = !plan.machineFits && !plan.humanFits
      ? "印刷機・人 ともに"
      : (!plan.machineFits ? "印刷機が" : "人(1人)が");
    banner.textContent = `この配分は1日に収まりません。${over} 超過しています（律速 ${bindName} ${bindUsage}%）。`;
  }
}

function renderCard(prefix, usage, fits, spareMinutes, busyMinutes, nightText) {
  const card = $(`#${prefix}Card`);
  card.classList.toggle("is-ok", fits);
  card.classList.toggle("is-short", !fits);
  $(`#${prefix}Count`).textContent = `${Math.min(999, Math.round(usage * 100))}%`;
  $(`#${prefix}Status`).textContent = fits
    ? `収まる / 余裕 ${formatMinutes(Math.max(0, spareMinutes))}`
    : `超過 ${formatMinutes(Math.abs(spareMinutes))}`;
  $(`#${prefix}Usage`).textContent = formatMinutes(busyMinutes);
  $(`#${prefix}Delta`).textContent = fits
    ? `+${formatMinutes(Math.max(0, spareMinutes))}`
    : `-${formatMinutes(Math.abs(spareMinutes))}`;
  $(`#${prefix}Night`).textContent = nightText;
}

function renderCards(plan, inputs) {
  renderCard(
    "printOnly",
    plan.machineUsage,
    plan.machineFits,
    plan.spareMachine,
    plan.machineMakespan,
    inputs.nightMinutes > 0 ? `夜勤追加 ${plan.nightCanvas}枚` : "夜勤追加 0枚",
  );
  renderCard(
    "fullWork",
    plan.humanUsage,
    plan.humanFits,
    plan.spareHuman,
    plan.humanMinutes,
    plan.feasible ? `余力でキャンバス +${plan.addableCanvas}枚` : "余力なし",
  );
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
    const day = capacityFor(product, inputs.workMinutes, inputs.settings);
    const night = capacityFor(product, inputs.nightMinutes, inputs.settings);
    return `
      <tr>
        <td>${product.brand} ${product.name}</td>
        <td>${product.perCycle}件</td>
        <td>${product.perCycle * inputs.printers}件</td>
        <td>${formatMinutes(day.cycleMinutes)}</td>
        <td>${day.count * inputs.printers}件</td>
        <td>${(day.count + night.count) * inputs.printers}件</td>
      </tr>
    `;
  }).join("");
}

function renderBreakdown(plan, inputs) {
  const rows = [
    ["機械タイムライン（2台並列・段取り＋印刷）", plan.machineMakespan, "machine"],
    ["人：段取り", plan.prepLaborMin, "human"],
    ["人：データ作成", plan.prep.total, "human"],
    ["人：発送作業", plan.shipping.total, "human"],
  ];
  $("#breakdown").innerHTML = rows.map(([label, value, kind]) => `
    <div class="breakdown-item ${kind}">
      <div><span>${label}</span><strong>${formatMinutes(value)}</strong></div>
      <div class="bar"><span style="width:${Math.min(100, Math.round(value / inputs.workMinutes * 100))}%"></span></div>
    </div>
  `).join("");
}

function render() {
  const inputs = getInputs();
  const plan = calculatePlan(inputs);
  renderInputs(inputs);
  renderVerdict(plan);
  renderCards(plan, inputs);
  renderDetails(inputs);
  renderBaseline();
  renderProductRows(inputs);
  renderBreakdown(plan, inputs);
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
