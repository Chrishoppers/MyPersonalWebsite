namespace MyPersonalWebsite.PackSort.Services.Devices;

/// <summary>
/// 设备适配抽象：扫码枪 / 摄像头 / 标签打印机等外设都实现这一接口，
/// 注册进 PackSortDeviceRegistry 后会在工作台与入口页展示。
/// 后续接入实体硬件时，只需新增适配器并把采集到的条码文本交给
/// POST /PackSort/api/sessions/{id}/action（type=scan, rawCode=...）。
/// </summary>
public interface IPackSortDeviceAdapter
{
    string Id { get; }
    string Name { get; }
    /// <summary>scanner | printer</summary>
    string Kind { get; }
    string Description { get; }
    /// <summary>当前接入方式（浏览器摄像头 / 键盘模拟 / PDF 打印 ...）</summary>
    string Mode { get; }
    bool IsReady { get; }
}

/// <summary>扫码输入设备：把原始条码文本回传到 /PackSort/api。</summary>
public interface IPackSortScannerAdapter : IPackSortDeviceAdapter
{
    /// <summary>camera | keyboard-wedge | serial 等输入形态。</summary>
    string Transport { get; }
}

/// <summary>标签 / 条码输出设备：生成可打印物料。</summary>
public interface IPackSortPrinterAdapter : IPackSortDeviceAdapter
{
    string OutputFormat { get; }
    IReadOnlyList<string> Assets { get; }
}

public sealed class CameraBarcodeScannerAdapter : IPackSortScannerAdapter
{
    public string Id => "scanner.camera";
    public string Name => "摄像头扫码（扫码端）";
    public string Kind => "scanner";
    public string Description => "扫码端调用手机 / 电脑摄像头识别 Code 128 条码，识别结果实时回传显示端。";
    public string Mode => "Web Camera · BarcodeDetector / ZXing 双引擎";
    public string Transport => "camera";
    public bool IsReady => true;
}

public sealed class KeyboardWedgeScannerAdapter : IPackSortScannerAdapter
{
    public string Id => "scanner.keyboard-wedge";
    public string Name => "键盘模拟扫码枪（HID）";
    public string Kind => "scanner";
    public string Description => "实体 USB / 蓝牙扫码枪默认为键盘输入：在扫码端页面直接扫入条码并回车即可，无需驱动。";
    public string Mode => "HID Keyboard Wedge · Enter 提交";
    public string Transport => "keyboard-wedge";
    public bool IsReady => true;
}

public sealed class ManualTileScannerAdapter : IPackSortScannerAdapter
{
    public string Id => "scanner.simulator";
    public string Name => "内置模拟扫码面板";
    public string Kind => "scanner";
    public string Description => "没有摄像头或实体扫码枪时，可在扫码端点击模拟条码卡完成全流程演练与验收测试。";
    public string Mode => "Touch / Click · 条码卡";
    public string Transport => "simulator";
    public bool IsReady => true;
}

public sealed class PdfSheetPrinterAdapter : IPackSortPrinterAdapter
{
    public string Id => "printer.pdf-sheets";
    public string Name => "PDF 条码卡 / 标签打印";
    public string Kind => "printer";
    public string Description => "生成 A4 可打印的包装规格卡、标签贴纸与数字确认卡；可任意打印机或后续标签机输出。";
    public string Mode => "A4 PDF · Code 128";
    public string OutputFormat => "pdf";
    public bool IsReady => true;
    public IReadOnlyList<string> Assets => new[]
    {
        "/pack-sort/print/packaging-specs.pdf",
        "/pack-sort/print/labels.pdf",
        "/pack-sort/print/numeric-cards.pdf",
        "/pack-sort/print/all-in-one.pdf"
    };
}

/// <summary>所有已接入设备的只读注册表。</summary>
public sealed class PackSortDeviceRegistry
{
    private readonly IReadOnlyList<IPackSortDeviceAdapter> _adapters;
    public PackSortDeviceRegistry(IEnumerable<IPackSortDeviceAdapter> adapters) => _adapters = adapters.ToList();
    public IReadOnlyList<IPackSortDeviceAdapter> All => _adapters;
    public IReadOnlyList<IPackSortScannerAdapter> Scanners => _adapters.OfType<IPackSortScannerAdapter>().ToList();
    public IReadOnlyList<IPackSortPrinterAdapter> Printers => _adapters.OfType<IPackSortPrinterAdapter>().ToList();
}

// 说明：实体 USB 扫码枪按 HID 键盘协议即可接入；若后续需要串口 / 蓝牙 SPP 或 ESC/POS 标签机，
// 新增 IPackSortScannerAdapter / IPackSortPrinterAdapter 实现并在 Program.cs 注册为单例即可，
// 显示端、扫码端与 API 协议无需改动。
