(function () {
  "use strict";

  var statusEl = document.getElementById("pdfExportStatus");
  var statusTextEl = document.getElementById("pdfExportStatusText");
  var downloadBtn = document.getElementById("downloadPdfAgain");
  var summaryEl = document.getElementById("pdfExportSummary");
  var fallbackEl = document.getElementById("pdfExportFallback");
  var pages = Array.prototype.slice.call(document.querySelectorAll(".pdf-sheet"));
  var detailsSheet = document.getElementById("passDetailsSheet");
  var exportPromise = null;

  window.__passPdfState = "preparing";
  window.__passPdfError = "";
  window.__passPdfDownloaded = false;

  // 真实姓名、邮箱、标签和留言都由管理员填写。遇到较长的组合时，
  // 逐级收紧第 1 页资料栏的排版，保证详情完整留在纸内，不挤压第 2 页指南。
  // 页数始终固定为 2 页（两个 .pdf-sheet），不会因文字多而自动分页。
  function fitDetailsSheet() {
    if (!detailsSheet) return;
    detailsSheet.classList.remove("fit-tight", "fit-tighter");
    if (detailsSheet.scrollHeight > detailsSheet.clientHeight + 1) {
      detailsSheet.classList.add("fit-tight");
    }
    if (detailsSheet.scrollHeight > detailsSheet.clientHeight + 1) {
      detailsSheet.classList.add("fit-tighter");
    }
  }

  function setStatus(state, text) {
    if (statusEl) statusEl.setAttribute("data-state", state);
    if (statusTextEl) statusTextEl.textContent = text;
  }

  function setSummary(text, isError) {
    if (!summaryEl) return;
    summaryEl.textContent = text;
    summaryEl.style.color = isError ? "#ffb4bb" : "";
  }

  async function waitForAssets() {
    if (document.fonts && document.fonts.ready) {
      try { await document.fonts.ready; } catch (e) { /* system fonts are fine */ }
    }
    await Promise.all(Array.prototype.map.call(document.images, function (img) {
      if (img.complete && img.naturalWidth > 0) {
        if (img.decode) return img.decode().catch(function () { return undefined; });
        return Promise.resolve();
      }
      return new Promise(function (resolve, reject) {
        img.addEventListener("load", resolve, { once: true });
        img.addEventListener("error", function () { reject(new Error("图片加载失败：" + img.src)); }, { once: true });
      });
    }));
    await new Promise(function (resolve) {
      requestAnimationFrame(function () { requestAnimationFrame(resolve); });
    });
  }

  async function buildPdf() {
    if (!window.html2canvas || !window.jspdf || !window.jspdf.jsPDF) {
      throw new Error("PDF 组件未加载，请刷新页面重试");
    }
    if (pages.length !== 2) throw new Error("PDF 页面模板数量不正确");

    await waitForAssets();
    fitDetailsSheet();
    var JsPDF = window.jspdf.jsPDF;
    var pdf = new JsPDF({ orientation: "landscape", unit: "mm", format: "a4", compress: true });

    for (var i = 0; i < pages.length; i++) {
      var page = pages[i];
      var canvas = await window.html2canvas(page, {
        scale: 2,
        backgroundColor: i === 0 ? "#f7f2e8" : "#f7f2e8",
        useCORS: true,
        allowTaint: false,
        logging: false,
        scrollX: 0,
        scrollY: 0,
        width: page.offsetWidth,
        height: page.offsetHeight,
        windowWidth: Math.max(document.documentElement.clientWidth, 1280),
        windowHeight: Math.max(document.documentElement.clientHeight, 900)
      });
      var image = canvas.toDataURL("image/jpeg", 0.95);
      if (i > 0) pdf.addPage("a4", "landscape");
      pdf.addImage(image, "JPEG", 0, 0, 297, 210, undefined, "FAST");
      canvas.width = 1;
      canvas.height = 1;
    }

    var blob = pdf.output("blob");
    var name = document.body.getAttribute("data-export-name") || "扫码注册通行证.pdf";
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.style.display = "none";
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 30000);

    window.__passPdfDownloaded = true;
    window.__passPdfFilename = name;
    return blob;
  }

  function downloadPdf() {
    if (exportPromise) return exportPromise;
    if (downloadBtn) downloadBtn.disabled = true;
    if (fallbackEl) fallbackEl.hidden = true;
    setStatus("working", "正在生成 PDF…");
    setSummary("正在生成两页高清 PDF，请稍候。页面保持打开时不要关闭标签页。", false);

    exportPromise = buildPdf().then(function (blob) {
      window.__passPdfState = "done";
      setStatus("success", "已生成并开始下载");
      setSummary("PDF 已生成并开始下载。若浏览器没有弹出下载，请点击上方「再次下载 PDF」；也可以使用「打印 / 另存为 PDF」。", false);
      return blob;
    }).catch(function (error) {
      console.error("生成通行证 PDF 失败", error);
      window.__passPdfState = "error";
      window.__passPdfError = String(error && error.message ? error.message : error);
      setStatus("error", "生成失败");
      setSummary("浏览器端生成失败：" + window.__passPdfError + "。请点击「打印 / 另存为 PDF」重试，或刷新页面再试。", true);
      if (fallbackEl) fallbackEl.hidden = false;
      throw error;
    }).finally(function () {
      if (downloadBtn) downloadBtn.disabled = false;
      exportPromise = null;
    });

    exportPromise.catch(function () { /* 错误已在上方状态区展示 */ });
    return exportPromise;
  }

  if (downloadBtn) {
    downloadBtn.addEventListener("click", function () {
      downloadPdf().catch(function () { /* 错误已展示 */ });
    });
  }

  fitDetailsSheet();

  window.addEventListener("load", function () {
    downloadPdf().catch(function () { /* 错误已展示 */ });
  });
})();
